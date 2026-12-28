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

    await page.click('a[href="/insights"]')
    await page.waitForSelector('#upload-section')

    check('only the stored exports are offered, no file dialog',
        (await page.locator('.picker-row').count()) === 1)

    await page.click('.picker-row')
    await page.waitForSelector('#dashboard-view')

    // 19 bookings across 2024 and 2025. The export holds one booking of 1,200 JPY and a test
    // run has no exchange rate key, so JPY cannot be grouped and is left out: the income is
    // every EUR credit, 2,500 + 2,500 + 2,600 + 320 + 2,700 = 10,620, and the expenses are
    // every EUR debit, 85.40 + 900 + 78.50 + 42.10 + 900 + 59 + 240 in 2024 and 95.75 + 82
    // + 24 + 31.20 + 950 + 39.90 in 2025, so 2,305.00 + 1,222.85 = 3,527.85. The 1,200 JPY
    // are not in it: added raw they would read as 1,200 EUR.
    const tiles = page.locator('.stat-tile .stat-value')
    check('income, expenses and the net are totalled over the whole export',
        close(await amountIn(tiles.nth(0)), 10620)
        && close(await amountIn(tiles.nth(1)), 3527.85)
        && close(await amountIn(tiles.nth(2)), 7092.15),
        `${await tiles.nth(0).innerText()} / ${await tiles.nth(1).innerText()} / ${await tiles.nth(2).innerText()}`)

    // State three of the brief: no rate at all, so the currency is out and always said so.
    const excluded = page.locator('#excluded-currency-notice')
    check('a currency without any rate is named as excluded, with its own bookings and sum',
        (await excluded.count()) === 1
        && (await excluded.innerText()).includes('JPY')
        && /1[.,]200/.test(await excluded.innerText()),
        await excluded.innerText())
    check('and nothing is marked as merely approximated while it is excluded',
        (await page.locator('#approximate-rates-notice').count()) === 0
        && (await page.locator('.rate-approximate').count()) === 0)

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
    // 2024 alone: 2,500 + 2,500 + 2,600 + 320 in, and the seven EUR debits above, 2,305.00 out.
    check('picking a year narrows every figure to it',
        close(await amountIn(tiles.nth(0)), 7920) && close(await amountIn(tiles.nth(1)), 2305),
        `${await tiles.nth(0).innerText()} / ${await tiles.nth(1).innerText()}`)

    await page.selectOption('#year-select', 'all')

    // --- Transactions ------------------------------------------------------
    await page.click('[data-view="transactions"]')
    await page.waitForSelector('#tx-table')
    check('every groupable booking is listed - 19 in the export less the one in JPY',
        (await page.locator('#transactions-table-body tr').count()) === 18,
        String(await page.locator('#transactions-table-body tr').count()))
    check('the count says how many are shown',
        (await page.locator('#tx-count').innerText()).includes('18'),
        await page.locator('#tx-count').innerText())

    await page.fill('#transaction-search', 'wohnen')
    await page.waitForFunction(() => document.querySelectorAll('#transactions-table-body tr').length === 5)
    check('the search matches what the row shows', true)
    await page.fill('#transaction-search', '')
    await page.waitForFunction(() => document.querySelectorAll('#transactions-table-body tr').length === 18)

    await page.click('.tx-sort[data-sort="amount"]')
    const first = await amountIn(page.locator('#transactions-table-body tr').first().locator('td').nth(3))
    await page.click('.tx-sort[data-sort="amount"]')
    const reversed = await amountIn(page.locator('#transactions-table-body tr').first().locator('td').nth(3))
    check('a column sorts both ways', first !== reversed, `${first} vs ${reversed}`)

    // The entries follow the export: it holds EUR and JPY, so those two and the grouped one.
    const offered = await page.locator('#currency-select option')
        .evaluateAll((nodes) => nodes.map((node) => `${node.value}=${node.textContent.trim()}`))
    check('one entry per currency in the export plus the grouped one, which names what it groups into',
        offered.length === 3
        && offered[0].startsWith('ALL_CURRENCIES=') && offered[0].includes('EUR')
        && offered[1] === 'EUR=EUR' && offered[2] === 'JPY=JPY',
        offered.join(' | '))

    await page.selectOption('#currency-select', 'JPY')
    await page.waitForFunction(() => document.querySelectorAll('#transactions-table-body tr').length === 1)
    check('one concrete currency lists its own booking with nothing converted',
        (await amountIn(page.locator('#transactions-table-body tr').first().locator('td').nth(3))) === 1200
        && (await page.locator('#excluded-currency-notice').count()) === 0,
        await page.locator('#transactions-table-body tr').first().locator('td').nth(3).innerText())

    // The choice is global, so it has to mean the same thing after a change of view.
    await page.click('[data-view="dashboard"]')
    await page.waitForSelector('#dashboard-view')
    await page.waitForFunction(() =>
        !/3[.,]527/.test(document.querySelectorAll('.stat-tile .stat-value')[1]?.textContent ?? '3,527'))
    check('it survives the change of view, and the tile is a genuine total in that currency',
        (await page.locator('#currency-select').inputValue()) === 'JPY'
        && (await amountIn(tiles.nth(1))) === 1200,
        `${await page.locator('#currency-select').inputValue()} / ${await tiles.nth(1).innerText()}`)
    await page.click('[data-view="transactions"]')
    await page.waitForSelector('#tx-table')

    await page.selectOption('#currency-select', 'ALL_CURRENCIES')
    await page.waitForFunction(() => document.querySelectorAll('#transactions-table-body tr').length === 18)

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
    check('the currency switch is reachable from the timeline, whose sums it governs',
        (await page.locator('#currency-filter').count()) === 1)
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

    // --- Rates that do exist -----------------------------------------------
    // A test run has no rate key, so the two remaining states are posed by answering the rate
    // API from here. The JPY booking is of 12.02.24; the months fetched around it are
    // 2024-01, 2024-02 and 2024-03, and which of them answers decides how far the only rate
    // on offer lies from the booking.
    const answerRatesFor = async (month, day) => {
        await page.unroute('**/api/rates/**')
        await page.route('**/api/rates/**', (route) => {
            if (!route.request().url().endsWith(`/2024/${month}`)) {
                return route.fulfill({ status: 503, body: 'no rates' })
            }
            return route.fulfill({
                contentType: 'application/json',
                body: JSON.stringify({
                    metadata: { year: '2024', month },
                    days: { [day]: { rates: { JPY: 160 } } },
                }),
            })
        })
        await page.click('#reset-upload-btn')
        await page.waitForSelector('#upload-section')
        await page.click('.picker-row')
        await page.waitForSelector('#dashboard-view')
    }

    // State one: a rate published on the booking's own day, 160 JPY to the EUR, so the
    // 1,200 JPY are 7.50 EUR and the expenses read 3,527.85 + 7.50 = 3,535.35.
    await answerRatesFor('02', '12')
    await page.waitForFunction(() => document.querySelectorAll('#excluded-currency-notice').length === 0)
    check('a rate on the booking\'s own day converts it into the grouped total, unmarked',
        close(await amountIn(tiles.nth(1)), 3535.35)
        && (await page.locator('#approximate-rates-notice').count()) === 0
        && (await page.locator('.rate-approximate').count()) === 0,
        await tiles.nth(1).innerText())

    // State two: the same rate, but published on 31.03.24 - 48 days from 12.02.24, past the
    // 30-day limit. The amount is converted all the same, so the total is the one above.
    await answerRatesFor('03', '31')
    await page.waitForSelector('#approximate-rates-notice')
    check('a rate further away than the limit still converts, and the total is marked',
        close(await amountIn(tiles.nth(1)), 3535.35)
        && (await page.locator('#excluded-currency-notice').count()) === 0
        && (await page.locator('.stat-tile .rate-approximate').count()) > 0,
        await tiles.nth(1).innerText())

    await page.click('#approximate-rates-toggle')
    await page.waitForSelector('#approximate-rates-list tbody tr')
    const listed = page.locator('#approximate-rates-list tbody tr')
    check('and which booking it was, with the rate used and its distance, can be read off',
        (await listed.count()) === 1
        && (await listed.first().innerText()).includes('Onigiri')
        && /48/.test(await listed.first().innerText()),
        await listed.first().innerText())

    // The tile says only that something behind the total was approximated. The marker on the
    // booking's own row is what ties that back to a single amount, so it is held here as well,
    // and in the very row the list above named.
    await page.click('[data-view="transactions"]')
    await page.waitForSelector('#tx-table')
    const onigiriRow = page.locator('#transactions-table-body tr', { hasText: 'Onigiri' })
    check('the booking itself is flagged in the list too',
        (await page.locator('#transactions-table-body .rate-approximate').count()) > 0
        && (await onigiriRow.locator('.rate-approximate').count()) === 1,
        await onigiriRow.first().innerText())

    await page.unroute('**/api/rates/**')

    // --- Starting over -----------------------------------------------------
    await page.click('#reset-upload-btn')
    await page.waitForSelector('#upload-section')
    check('the export can be put aside to pick another', true)
}
