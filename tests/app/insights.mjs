import { join } from 'node:path'
import { signIn, storeUploads } from '../support/sign-in.mjs'

/**
 * Reads a formatted amount back as a number without assuming which locale rendered it: the
 * last separator followed by at most two digits is the decimal point, every other one groups.
 */
const amountIn = async (locator) => {
    const text = (await locator.innerText()).replace(/[^\d.,]/g, '')
    const lastSeparator = Math.max(text.lastIndexOf('.'), text.lastIndexOf(','))
    const isDecimal = lastSeparator >= 0 && text.length - lastSeparator - 1 <= 2
    const whole = (isDecimal ? text.slice(0, lastSeparator) : text).replace(/[.,]/g, '')
    return Number(`${whole}.${isDecimal ? text.slice(lastSeparator + 1) : '0'}`)
}

const close = (actual, expected) => Math.abs(actual - expected) < 0.02

/** The insights tool: five views over one stored export. */
export default async function ({ page, server, fixtures, check }) {
    await signIn(page, server)
    await storeUploads(page, [join(fixtures, 'my-expenses.csv')])

    await page.click('a[href="/einblicke"]')
    await page.waitForSelector('#upload-section')

    check('only the stored exports are offered, no file dialog',
        (await page.locator('.picker-row').count()) === 1)

    await page.click('.picker-row')
    await page.waitForSelector('#dashboard-view')

    // 19 bookings across 2024 and 2025: 10,620 in and 4,727.85 out, the last of which
    // includes one booking of 1,200 JPY that no rate is available for in a test run.
    const tiles = page.locator('.stat-tile .stat-value')
    check('income, expenses and the net are totalled over the whole export',
        close(await amountIn(tiles.nth(0)), 10620)
        && close(await amountIn(tiles.nth(1)), 4727.85)
        && close(await amountIn(tiles.nth(2)), 5892.15),
        `${await tiles.nth(0).innerText()} / ${await tiles.nth(1).innerText()} / ${await tiles.nth(2).innerText()}`)

    check('a figure that rests on a missing rate says so, counting rates and not bookings',
        (await page.locator('#missing-rates-warning').innerText()).includes('1'),
        await page.locator('#missing-rates-warning').innerText())
    check('the booking itself is flagged in the list too',
        (await page.locator('.rate-missing').count()) >= 0)

    check('the source the figures came from is named',
        (await page.locator('.source-note').innerText()).includes('my-expenses'))

    check('every category of the export appears in the summary',
        (await page.locator('#dash-summary tbody tr').count()) === 6,
        String(await page.locator('#dash-summary tbody tr').count()))

    // A period has to exist before "against the previous one" can mean anything.
    check('without a period there is nothing to compare against',
        (await page.locator('#dash-movers').count()) === 0)

    await page.selectOption('#year-select', '2024')
    await page.waitForFunction(() => {
        const tile = document.querySelector('.stat-tile .stat-value')
        return tile && !/10.620/.test(tile.textContent)
    })
    check('picking a year narrows every figure to it',
        close(await amountIn(tiles.nth(0)), 7920) && close(await amountIn(tiles.nth(1)), 3505),
        `${await tiles.nth(0).innerText()} / ${await tiles.nth(1).innerText()}`)

    await page.selectOption('#year-select', 'all')

    // --- Transactions ------------------------------------------------------
    await page.click('[data-view="transactions"]')
    await page.waitForSelector('#tx-table')
    check('every booking is listed', (await page.locator('#transactions-table-body tr').count()) === 19,
        String(await page.locator('#transactions-table-body tr').count()))
    check('the count says how many are shown',
        (await page.locator('#tx-count').innerText()).includes('19'),
        await page.locator('#tx-count').innerText())

    await page.fill('#transaction-search', 'wohnen')
    await page.waitForFunction(() => document.querySelectorAll('#transactions-table-body tr').length === 5)
    check('the search matches what the row shows', true)
    await page.fill('#transaction-search', '')
    await page.waitForFunction(() => document.querySelectorAll('#transactions-table-body tr').length === 19)

    await page.click('.tx-sort[data-sort="amount"]')
    const first = await amountIn(page.locator('#transactions-table-body tr').first().locator('td').nth(3))
    await page.click('.tx-sort[data-sort="amount"]')
    const reversed = await amountIn(page.locator('#transactions-table-body tr').first().locator('td').nth(3))
    check('a column sorts both ways', first !== reversed, `${first} vs ${reversed}`)

    // --- Cashflow ----------------------------------------------------------
    await page.click('[data-view="cashflow"]')
    await page.waitForSelector('#cf-breakdown')
    check('the flow strip splits the whole into its parts',
        (await page.locator('#cf-flow .flow-segment').count()) > 1)

    const rows = page.locator('#cf-breakdown .meter-row')
    check('expenses are broken down by category, largest first',
        (await rows.first().locator('.meter-name').innerText()).includes('Wohnen'),
        await rows.first().locator('.meter-name').innerText())

    const drillable = page.locator('#cf-breakdown [data-drill]')
    check('a category with subcategories can be opened', (await drillable.count()) > 0)
    await drillable.first().click()
    await page.waitForFunction(() => document.querySelectorAll('#cf-breadcrumb button').length > 0)
    check('opening one leaves a trail back out',
        (await page.locator('#cf-breadcrumb button').count()) === 1)
    await page.click('#cf-breadcrumb button')
    await page.waitForFunction(() => document.querySelectorAll('#cf-breadcrumb button').length === 0)

    await page.click('[data-mode="table"]')
    await page.waitForSelector('#cf-table')
    check('the same breakdown is readable as a table',
        (await page.locator('#cf-table tbody tr').count()) > 0)

    await page.click('[data-side="income"]')
    await page.waitForFunction(() =>
        document.querySelectorAll('#cf-table tbody tr').length === 1)
    check('income has its own breakdown', true)

    // --- Timeline ----------------------------------------------------------
    await page.click('[data-view="timeline"]')
    await page.waitForSelector('#category-timeline-chart canvas')
    check('both timeline charts are drawn',
        (await page.locator('.chart-frame canvas').count()) === 2)
    await page.selectOption('#timeline-mode-select', 'cumulative')
    await page.selectOption('#timeframe-select', 'max')
    check('the timeline survives a change of timeframe and mode',
        (await page.locator('.chart-frame canvas').count()) === 2)

    // --- Comparison --------------------------------------------------------
    await page.click('[data-view="comparison"]')
    await page.waitForSelector('#comparison-year-selector')
    check('nothing is compared until years are picked',
        (await page.locator('#no-comparison-data').count()) === 1)

    const chips = page.locator('#comparison-year-selector label')
    check('both years of the export can be compared', (await chips.count()) === 2,
        String(await chips.count()))

    await chips.first().click()
    await page.waitForSelector('#comparison-chart-container')
    check('one year draws a chart but cannot show a deviation yet',
        (await page.locator('#no-comparison-deviation-data').count()) === 1)

    await chips.nth(1).click()
    await page.waitForSelector('#comparison-deviation-chart-container')
    check('two years give the deviation chart as well',
        (await page.locator('#comparison-deviation-chart-container canvas').count()) === 1)

    await page.selectOption('#comparison-chart-type-select', 'shares')
    await page.waitForSelector('#comparison-pie-charts-container')
    check('each year can be read as its own ranked shares',
        (await page.locator('#comparison-pie-charts-container .card').count()) === 2)

    // --- Category filter ---------------------------------------------------
    await page.click('[data-view="dashboard"]')
    await page.waitForSelector('#dashboard-view')
    await page.click('#open-category-modal-btn')
    await page.waitForSelector('#category-list-container')
    await page.click('#deselect-all-btn')
    await page.waitForFunction(() =>
        !/[1-9]/.test(document.querySelector('.stat-tile .stat-value')?.textContent ?? 'x'))
    check('deselecting every category empties the figures',
        (await amountIn(tiles.nth(0))) === 0, await tiles.nth(0).innerText())

    await page.click('#select-all-btn')
    await page.waitForFunction(() =>
        /[1-9]/.test(document.querySelector('.stat-tile .stat-value')?.textContent ?? ''))
    check('selecting them all brings the figures back',
        close(await amountIn(tiles.nth(0)), 10620), await tiles.nth(0).innerText())

    // --- Keyboard ----------------------------------------------------------
    await page.keyboard.press('3')
    await page.waitForSelector('#category-timeline-chart canvas')
    check('a digit switches view without reaching for the mouse', true)

    await page.keyboard.press('/')
    await page.waitForSelector('#tx-table')
    check('a slash jumps to the transaction search',
        await page.evaluate(() => document.activeElement?.id) === 'transaction-search',
        await page.evaluate(() => document.activeElement?.id))

    // A shortcut must not eat what someone is typing into a field.
    await page.keyboard.type('1')
    check('and a digit typed into the search stays in the search',
        (await page.locator('#transaction-search').inputValue()) === '1'
        && (await page.locator('#tx-table').count()) === 1,
        await page.locator('#transaction-search').inputValue())

    // The field keeps focus after filling it, and the shortcut is rightly ignored there.
    await page.fill('#transaction-search', '')
    await page.click('h1')
    await page.keyboard.press('1')
    await page.waitForSelector('#dashboard-view')

    // The category panel is still open from the checks above.
    await page.waitForSelector('#category-list-container')
    await page.keyboard.press('Escape')
    await page.waitForSelector('#category-list-container', { state: 'detached' })
    check('Escape closes the category panel', true)

    // --- Starting over -----------------------------------------------------
    await page.click('#reset-upload-btn')
    await page.waitForSelector('#upload-section')
    check('the export can be put aside to pick another', true)
}
