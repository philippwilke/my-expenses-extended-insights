export default async function ({ page, base, check }) {
    await page.goto(`${base}/index.html`, { waitUntil: 'networkidle' });

    const cards = await page.locator('#tool-grid a').count();
    check('lists every tool from tools.json', cards === 3, `${cards} cards`);

    const links = await page.locator('#tool-grid a').evaluateAll(els => els.map(e => e.getAttribute('href')));
    check('links point at the tool folders',
        links.join(',') === 'insights,statement-parser,differ', links.join(','));

    // The grid is driven by tools.json; a broken file must say so, not sit empty.
    await page.route('**/tools.json', r => r.fulfill({ status: 500, body: '' }));
    await page.reload({ waitUntil: 'networkidle' });
    check('a failing tools.json is reported',
        (await page.locator('#tool-grid').innerText()).length > 0 &&
        /tools\.json/.test(await page.locator('#tool-grid').innerText()),
        (await page.locator('#tool-grid').innerText()).slice(0, 60));

    await page.route('**/tools.json', r => r.fulfill({ contentType: 'application/json', body: '[]' }));
    await page.reload({ waitUntil: 'networkidle' });
    check('an empty list is reported too',
        (await page.locator('#tool-grid a').count()) === 0 &&
        (await page.locator('#tool-grid').innerText()).trim().length > 0,
        (await page.locator('#tool-grid').innerText()).slice(0, 60));

    await page.unroute('**/tools.json');
    await page.reload({ waitUntil: 'networkidle' });

    check('the footer states the year',
        /20\d\d/.test(await page.locator('#copyright').innerText()),
        await page.locator('#copyright').innerText());

    // The 500 above is provoked on purpose and logged on purpose.
    return ['Could not load tools.json'];
}
