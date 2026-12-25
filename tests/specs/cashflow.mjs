import { join } from 'node:path';

const rowTexts = async (page) =>
    (await page.locator('#cf-breakdown .meter-row').allInnerTexts())
        .map(t => t.replace(/\s+/g, ' ').trim());

export default async function ({ page, base, fixtures, check }) {
    await page.goto(`${base}/insights/index.html`, { waitUntil: 'networkidle' });
    await page.setInputFiles('#csv-file-input', join(fixtures, 'my-expenses.csv'));
    await page.waitForSelector('#dashboard-section:not(.hidden)');
    await page.selectOption('#lang-switcher', 'de');
    await page.click('.view-btn[data-view="cashflow"]');

    const text = id => page.locator(`#${id}`).innerText();

    check('income, expenses and balance are stated',
        (await text('cf-income')).includes('10.620') &&
        (await text('cf-expense')).includes('4.727') &&
        (await text('cf-net')).includes('5.892'),
        `${await text('cf-income')} / ${await text('cf-expense')} / ${await text('cf-net')}`);

    check('the savings rate is derived from them',
        (await text('cf-rate')).startsWith('55,5'), await text('cf-rate'));

    // The whole splits into its parts; every part is also named in the legend,
    // so identity never rests on colour alone.
    const segments = await page.locator('.flow-segment').count();
    const legend = await page.locator('.flow-legend-item').count();
    check('the flow strip splits the whole and names every part',
        segments === legend && segments === 6, `${segments} segments / ${legend} legend entries`);

    const top = await rowTexts(page);
    check('categories are ranked, largest first',
        top[0].startsWith('Wohnen') && top.length === 5, top.join(' | '));
    check('every bar carries its own figure and share',
        top.every(t => /€/.test(t) && /%/.test(t)));

    // Drill-down: the level the old parser threw away.
    await page.locator('#cf-breakdown button.meter-row').first().click();
    const second = await rowTexts(page);
    check('a category opens into its subcategories',
        second.length === 2 && second[0].startsWith('Miete') && second[1].startsWith('Strom'),
        second.join(' | '));
    check('the breadcrumb shows the path',
        (await page.locator('#cf-breadcrumb').innerText()).replace(/\s+/g, ' ').trim() === 'Alle Ausgaben › Wohnen');

    await page.locator('#cf-breadcrumb button').first().click();
    check('the breadcrumb navigates back up', (await rowTexts(page)).length === 5);

    await page.click('#cf-side-income');
    const income = await rowTexts(page);
    check('the income side lists income categories',
        income.length === 1 && income[0].startsWith('Einkommen'), income.join(' | '));
    await page.locator('#cf-breakdown button.meter-row').first().click();
    check('income drills down too',
        (await rowTexts(page)).some(t => t.startsWith('Gehalt')), (await rowTexts(page)).join(' | '));
    await page.click('#cf-side-expense');

    // The table view is the twin every chart needs, not an extra.
    await page.click('#cf-mode-table');
    check('the table view replaces the bars',
        (await page.locator('#cf-table-wrap table').isVisible()) &&
        (await page.locator('#cf-breakdown').isHidden()));
    check('the table carries the same five rows',
        (await page.locator('#cf-table-wrap tbody tr').count()) === 5);
    await page.click('#cf-mode-bars');

    // Deltas only mean something once a period is selected.
    check('no period selected means no delta',
        (await text('cf-income-delta')).trim() === '');
    await page.selectOption('#year-select', '2025');
    check('selecting a year compares it with the one before',
        /€/.test(await text('cf-income-delta')) &&
        ['up', 'down', 'flat'].includes(await page.locator('#cf-income-delta').getAttribute('data-direction')),
        await text('cf-income-delta'));
    await page.selectOption('#year-select', 'all');

    // The shared filter must reach this view like any other.
    await page.click('#open-category-modal-btn');
    await page.click('#deselect-all-btn');
    await page.click('#close-category-modal-btn');
    check('the category filter empties the view',
        (await page.locator('#cf-breakdown .empty-note').count()) === 1);
    await page.click('#open-category-modal-btn');
    await page.click('#select-all-btn');
    await page.click('#close-category-modal-btn');
    check('and restores it', (await rowTexts(page)).length === 5);
}
