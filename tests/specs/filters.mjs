import { join } from 'node:path';

const EXPECTED_CONTROLS = {
    dashboard: ['Jahr', 'Monat', 'Währung', 'Kategorien filtern'],
    timeline: ['Zeitbereich', 'Darstellung'],
    comparison: ['Jahre vergleichen', 'Diagrammtyp', 'Daten', 'Währung'],
    transactions: ['Jahr', 'Monat', 'Währung', 'Kategorien filtern']
};

async function visibleControls(page) {
    const controls = [];
    for (const control of await page.locator('.filter-control').all()) {
        if (!(await control.isVisible())) continue;
        controls.push({
            label: (await control.locator('label').first().innerText()).trim(),
            order: Number(await control.evaluate(el => getComputedStyle(el).order)) || 0
        });
    }
    return controls.sort((a, b) => a.order - b.order).map(c => c.label);
}

export default async function ({ page, base, fixtures, check }) {
    await page.goto(`${base}/insights/index.html`, { waitUntil: 'networkidle' });
    await page.setInputFiles('#csv-file-input', join(fixtures, 'my-expenses.csv'));
    await page.waitForSelector('#dashboard-section:not(.hidden)');
    await page.selectOption('#lang-switcher', 'de');

    for (const [view, expected] of Object.entries(EXPECTED_CONTROLS)) {
        await page.click(`.view-btn[data-view="${view}"]`);
        const shown = await visibleControls(page);
        check(`${view} shows exactly the controls that apply to it`,
            JSON.stringify(shown) === JSON.stringify(expected), shown.join(' | '));
    }

    await page.click('.view-btn[data-view="comparison"]');
    await page.locator('.year-checkbox').nth(0).check();
    await page.locator('.year-checkbox').nth(1).check();

    await page.selectOption('#comparison-chart-type-select', 'pie');
    check('chart type switches to one pie per year',
        (await page.locator('#comparison-pie-charts-container canvas').count()) === 2);
    await page.selectOption('#comparison-chart-type-select', 'bar');
    check('and back to a bar chart',
        await page.evaluate(() => !!Chart.getChart(document.getElementById('comparison-chart'))));

    const barTotal = () => page.evaluate(() =>
        Chart.getChart(document.getElementById('comparison-chart'))
            .data.datasets.flatMap(d => d.data).reduce((a, b) => a + Math.abs(b), 0));

    const beforeCurrency = await barTotal();
    await page.selectOption('#currency-select', 'JPY_ONLY');
    const afterCurrency = await barTotal();
    check('the currency control reaches the comparison view',
        beforeCurrency !== afterCurrency,
        `${beforeCurrency.toFixed(2)} -> ${afterCurrency.toFixed(2)}`);
    await page.selectOption('#currency-select', 'EUR_CONVERTED');

    await page.click('.view-btn[data-view="timeline"]');
    await page.selectOption('#timeframe-select', '6m');
    await page.click('.view-btn[data-view="dashboard"]');
    await page.selectOption('#year-select', '2025');
    await page.click('.view-btn[data-view="timeline"]');
    check('the timeline keeps its timeframe across view switches',
        (await page.locator('#timeframe-select').inputValue()) === '6m');

    await page.click('.view-btn[data-view="comparison"]');
    check('the comparison keeps its selected years',
        (await page.locator('.year-checkbox:checked').count()) === 2);

    // Currency: all four modes reach the figures.
    await page.click('.view-btn[data-view="dashboard"]');
    const headline = () => page.locator('#dash-kpis .stat-value').first().innerText();
    const perMode = {};
    for (const mode of ['EUR_CONVERTED', 'EUR_ONLY', 'JPY_CONVERTED', 'JPY_ONLY']) {
        await page.selectOption('#currency-select', mode);
        perMode[mode] = (await headline()).trim();
    }
    check('every currency mode produces its own figure',
        perMode.EUR_CONVERTED.includes('€') && perMode.JPY_CONVERTED.includes('¥') &&
        perMode.EUR_ONLY !== perMode.JPY_ONLY,
        Object.entries(perMode).map(([k, v]) => `${k}=${v}`).join('  '));
    await page.selectOption('#currency-select', 'EUR_CONVERTED');

    // Individual category checkboxes, not just select-all/none.
    await page.click('#open-category-modal-btn');
    const before = await page.locator('#dash-summary tbody tr').count();
    await page.locator('.cat-filter-cb').first().uncheck();
    const after = await page.locator('#dash-summary tbody tr').count();
    check('unchecking a single category removes exactly that one',
        after === before - 1, `${before} -> ${after}`);
    await page.locator('.cat-filter-cb').first().check();
    await page.click('#close-category-modal-btn');

    // Comparison: the data-type control changes what is plotted.
    await page.click('.view-btn[data-view="comparison"]');
    const sum = () => page.evaluate(() =>
        Chart.getChart(document.getElementById('comparison-chart'))
            .data.datasets.flatMap(d => d.data).reduce((a, b) => a + Math.abs(b), 0));
    await page.selectOption('#comparison-data-type-select', 'income');
    const incomeOnly = await sum();
    await page.selectOption('#comparison-data-type-select', 'net');
    const net = await sum();
    check('the comparison data type changes the plot',
        incomeOnly !== net && incomeOnly > 0, `income=${incomeOnly.toFixed(2)} net=${net.toFixed(2)}`);

    // The API indicator reports a state rather than staying blank.
    check('the exchange-rate API status is shown',
        ['apiOnline', 'apiOffline'].includes(
            await page.locator('#api-status-indicator').getAttribute('data-i18n-key')),
        await page.locator('#api-status-indicator').innerText());

    // Theme toggle inside the tool, and charts re-read their colours.
    const beforeTheme = await page.evaluate(() => document.documentElement.dataset.theme);
    await page.click('#theme-toggle');
    const afterTheme = await page.evaluate(() => document.documentElement.dataset.theme);
    check('the theme toggles and the tokens follow',
        beforeTheme !== afterTheme &&
        (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--surface-card').trim()))
            === (afterTheme === 'dark' ? '#1e293b' : '#ffffff'),
        `${beforeTheme} -> ${afterTheme}`);
    await page.click('#theme-toggle');

    // Keyboard: the dialog closes with Escape and gives focus back, digits
    // switch view, "/" jumps to the search.
    await page.click('.view-btn[data-view="dashboard"]');
    await page.click('#open-category-modal-btn');
    check('the dialog takes focus when it opens',
        await page.evaluate(() => document.getElementById('category-modal').contains(document.activeElement)));
    await page.keyboard.press('Escape');
    check('Escape closes it and returns focus',
        (await page.locator('#category-modal').isHidden()) &&
        (await page.evaluate(() => document.activeElement.id)) === 'open-category-modal-btn');

    await page.locator('body').click();
    await page.keyboard.press('3');
    check('a digit switches view',
        (await page.locator('#timeline-view').isVisible()), await page.evaluate(() =>
            [...document.querySelectorAll('.view-container')].find(v => !v.classList.contains('hidden'))?.id));

    await page.keyboard.press('/');
    check('slash jumps to the transaction search',
        (await page.evaluate(() => document.activeElement.id)) === 'transaction-search');

    // A shortcut must not fire while typing in a field.
    await page.fill('#transaction-search', '3');
    check('digits typed into a field stay in the field',
        (await page.locator('#transactions-view').isVisible()) &&
        (await page.locator('#transaction-search').inputValue()) === '3');
    await page.fill('#transaction-search', '');
}
