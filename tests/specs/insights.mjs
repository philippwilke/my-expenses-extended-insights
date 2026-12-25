import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const TIMEFRAMES = ['1m', '6m', '1y', '2y', '3y', '5y', '10y', 'max'];

const chartTotal = (page, canvasId) => page.evaluate((id) => {
    const chart = Chart.getChart(document.getElementById(id));
    return chart ? chart.data.datasets.flatMap(d => d.data).reduce((a, b) => a + Math.abs(b), 0) : 0;
}, canvasId);

export default async function ({ page, base, fixtures, check }) {
    await page.goto(`${base}/insights/index.html`, { waitUntil: 'networkidle' });
    await page.setInputFiles('#csv-file-input', join(fixtures, 'my-expenses.csv'));
    await page.waitForSelector('#dashboard-section:not(.hidden)');
    await page.selectOption('#lang-switcher', 'de');

    const kpis = await page.locator('#dash-kpis .stat-value').allInnerTexts();
    check('the dashboard leads with the headline figures',
        kpis.length === 4 && kpis[0].includes('10.620') && kpis[3].includes('55,5'), kpis.join(' | '));

    const summaryRows = await page.locator('#dash-summary tbody tr').count();
    check('the summary lists one row per category', summaryRows === 6, `${summaryRows} rows`);

    check('top movers need a period to compare against',
        (await page.locator('#dash-movers .empty-note').count()) === 1);

    await page.selectOption('#year-select', '2025');
    const movers = (await page.locator('#dash-movers .meter-row').allInnerTexts())
        .map(t => t.replace(/\s+/g, ' ').trim());
    check('with a period they rank the biggest changes',
        movers.length > 0 && movers.every(m => /[+−]/.test(m) && /€/.test(m)), movers.join(' | '));
    check('a change is coloured by direction',
        (await page.locator('#dash-movers .stat-delta[data-direction]').count()) === movers.length);
    await page.selectOption('#year-select', 'all');

    await page.click('#open-category-modal-btn');
    const labels = await page.locator('#category-list-container label').allInnerTexts();
    check('dialog lists the real categories',
        labels.map(l => l.trim()).join(',') === 'Einkommen,Freizeit,Gesundheit,Lebensmittel,Transport,Wohnen',
        labels.join('|'));

    await page.click('#deselect-all-btn');
    check('deselecting empties the summary and says so',
        (await page.locator('#dash-summary tbody tr').count()) === 0 &&
        (await page.locator('#dash-summary .empty-note').count()) === 1);

    await page.click('#select-all-btn');
    check('select-all restores the summary',
        (await page.locator('#dash-summary tbody tr').count()) === summaryRows);
    await page.click('#close-category-modal-btn');

    await page.click('.view-btn[data-view="timeline"]');
    for (const timeframe of TIMEFRAMES) {
        await page.selectOption('#timeframe-select', timeframe);
        const category = await chartTotal(page, 'category-timeline-chart');
        const net = await chartTotal(page, 'net-timeline-chart');
        check(`timeline ${timeframe} plots both charts`, category > 0 && net > 0,
            `category=${category.toFixed(2)} net=${net.toFixed(2)}`);
    }

    await page.selectOption('#timeline-mode-select', 'cumulative');
    const endpoints = [];
    for (const timeframe of ['1m', '1y', 'max']) {
        await page.selectOption('#timeframe-select', timeframe);
        endpoints.push(await page.evaluate(() =>
            Chart.getChart(document.getElementById('net-timeline-chart')).data.datasets[0].data.at(-1)));
    }
    check('cumulative endpoint is the overall net whatever the timeframe',
        endpoints.every(v => Math.abs(v - endpoints[0]) < 0.01),
        endpoints.map(v => v.toFixed(2)).join(' / '));
    await page.selectOption('#timeline-mode-select', 'periodic');

    await page.click('.view-btn[data-view="comparison"]');
    check('comparison offers one checkbox per year',
        (await page.locator('.year-checkbox').count()) === 2);
    await page.locator('.year-checkbox').nth(0).check();
    await page.locator('.year-checkbox').nth(1).check();
    check('bar chart has one dataset per year',
        (await page.evaluate(() => Chart.getChart(document.getElementById('comparison-chart')).data.datasets.length)) === 2);
    check('deviation chart ranks categories',
        (await page.evaluate(() => Chart.getChart(document.getElementById('comparison-deviation-chart')).data.labels.length)) >= 3);

    await page.click('.view-btn[data-view="transactions"]');
    check('transaction list shows every row',
        (await page.locator('#transactions-table-body tr').count()) === 19);
    await page.fill('#transaction-search', 'miete');
    check('search narrows the list',
        (await page.locator('#transactions-table-body tr').count()) === 3);
    check('the search also matches the subcategory',
        await (async () => {
            await page.fill('#transaction-search', 'nebeneinkunft');
            return (await page.locator('#transactions-table-body tr').count()) === 1;
        })());
    await page.fill('#transaction-search', '');

    check('the row count is stated',
        /19/.test(await page.locator('#tx-count').innerText()), await page.locator('#tx-count').innerText());

    // Sorting: clicking a header sorts by it and flips on a second click.
    const firstAmount = async () => (await page.locator('#transactions-table-body tr td.numeric').first().innerText()).trim();
    await page.click('.tx-sort[data-sort="amount"]');
    const ascending = await firstAmount();
    check('sorting by amount marks the column',
        (await page.locator('th[aria-sort="ascending"] .tx-sort').getAttribute('data-sort')) === 'amount');
    await page.click('.tx-sort[data-sort="amount"]');
    const descending = await firstAmount();
    check('clicking again reverses it',
        ascending !== descending &&
        (await page.locator('th[aria-sort="descending"] .tx-sort').getAttribute('data-sort')) === 'amount',
        `${ascending} -> ${descending}`);
    await page.click('.tx-sort[data-sort="date"]');

    check('subcategories are shown under their category',
        (await page.locator('#transactions-table-body .row-sub').count()) > 0);

    // An amount that could not be converted still carries the target symbol,
    // so the row itself has to say that it is not converted.
    const unconverted = page.locator('#transactions-table-body .rate-missing');
    check('an unconverted amount is marked on its own row',
        (await unconverted.count()) === 1 &&
        /Wechselkurs/.test(await unconverted.first().getAttribute('title')),
        await unconverted.first().getAttribute('title'));

    await page.selectOption('#currency-select', 'JPY_ONLY');
    check('"JPY only" keeps only natively booked JPY rows',
        (await page.locator('#transactions-table-body tr').count()) === 1);

    await page.click('#open-category-modal-btn');
    const categoriesInJpyMode = await page.locator('.cat-filter-cb').count();
    await page.click('#select-all-btn');
    await page.click('#close-category-modal-btn');
    await page.selectOption('#currency-select', 'EUR_CONVERTED');
    await page.click('.view-btn[data-view="dashboard"]');
    check('the currency mode does not shrink the category filter',
        categoriesInJpyMode === 6 &&
        (await page.locator('#dashboard-view table tbody tr').count()) === summaryRows);

    await page.selectOption('#lang-switcher', 'ja');
    check('japanese reaches labels and month names',
        (await page.locator('.view-btn[data-view="dashboard"]').innerText()) === 'ダッシュボード' &&
        (await page.locator('#month-select option[value="01"]').innerText()) === '1月');
    await page.selectOption('#lang-switcher', 'de');

    await page.selectOption('#year-select', '2025');
    const rows2025 = await page.locator('#dashboard-view table tbody tr').count();
    check('year filter narrows the summary', rows2025 > 0 && rows2025 < summaryRows, `${rows2025} rows`);
    await page.selectOption('#year-select', 'all');

    await page.click('#reset-upload-btn');
    check('reset returns to the upload screen',
        (await page.locator('#upload-section').isVisible()) &&
        !(await page.locator('#dashboard-section').isVisible()));

    await page.setInputFiles('#csv-file-input', {
        name: 'no-columns.csv', mimeType: 'text/csv', buffer: Buffer.from('foo,bar\n1,2\n')
    });
    await page.waitForSelector('#upload-error:not(.hidden)');
    check('a CSV without date/amount columns is rejected with a message',
        /Spalten/.test(await page.locator('#upload-error').innerText()));
    check('the input is cleared so the same corrected file re-triggers',
        (await page.locator('#csv-file-input').inputValue()) === '');

    // Drag and drop must work here as it does in the statement parser.
    const csv = readFileSync(join(fixtures, 'my-expenses.csv'), 'utf8');
    await page.evaluate(async (content) => {
        const transfer = new DataTransfer();
        transfer.items.add(new File([content], 'my-expenses.csv', { type: 'text/csv' }));
        const zone = document.getElementById('csv-dropzone');
        zone.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: transfer }));
        zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    }, csv);
    await page.waitForSelector('#dashboard-section:not(.hidden)', { timeout: 10000 });
    check('a dropped CSV loads like a selected one',
        (await page.locator('#dash-summary tbody tr').count()) === 6);
    await page.click('#reset-upload-btn');

    // The palette has eight slots and never cycles, so a file with more
    // categories than that must fold the tail into one named series.
    // (The rejected upload above left us on the upload screen already.)
    await page.setInputFiles('#csv-file-input', join(fixtures, 'many-categories.csv'));
    await page.waitForSelector('#dashboard-section:not(.hidden)');
    await page.click('.view-btn[data-view="timeline"]');
    const series = await page.evaluate(() => {
        const chart = Chart.getChart(document.getElementById('category-timeline-chart'));
        return { labels: chart.data.datasets.map(d => d.label), colours: chart.data.datasets.map(d => d.borderColor) };
    });
    check('twelve categories fold into eight distinct series',
        series.labels.length === 8 &&
        series.labels.at(-1).startsWith('Andere') &&
        new Set(series.colours).size === 8,
        series.labels.join(' | '));
    await page.click('#reset-upload-btn');

    await page.setInputFiles('#csv-file-input', join(fixtures, 'foreign-currency.csv'));
    await page.waitForSelector('#dashboard-section:not(.hidden)');
    check('missing rates are counted per day/currency, not per transaction',
        /^2 /.test(await page.locator('#missing-rates-warning').innerText()),
        (await page.locator('#missing-rates-warning').innerText()).slice(0, 40));
}
