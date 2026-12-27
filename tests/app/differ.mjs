import { join } from 'node:path'
import { signIn, storeUploads } from '../support/sign-in.mjs'

/** The reconciliation tool, now fed from stored exports rather than a file dialog each time. */
export default async function ({ page, server, fixtures, check }) {
    await signIn(page, server)
    await storeUploads(page, [
        join(fixtures, 'differ-app.csv'),
        join(fixtures, 'paypay-statement.csv'),
        join(fixtures, 'paypay-statement-2.csv'),
    ])

    await page.click('a[href="/reconcile"]')
    await page.waitForSelector('.sources')

    const pickers = page.locator('.picker')
    check('the app export is offered on its own, the statements separately',
        (await pickers.first().locator('.picker-row').count()) === 1 &&
        (await pickers.nth(1).locator('.picker-row').count()) === 2)

    check('running without a choice says what is missing',
        await (async () => {
            await page.click('button.run')
            await page.waitForSelector('.form-error')
            return (await page.locator('.form-error').innerText()).length > 0
        })())

    await pickers.first().locator('.picker-row input').first().check()
    for (const box of await pickers.nth(1).locator('.picker-row input').all()) await box.check()
    await page.click('button.run')
    await page.waitForSelector('.diff-row')

    // The fixtures are built so that each outcome occurs: two matches, one amount typed in
    // wrongly, one booking only in the app, two only on the statements.
    const tally = (type) => page.locator(`[data-diff="${type}"]`).count()
    check('an exact pair counts as a match', (await tally('MATCH')) === 2, String(await tally('MATCH')))
    check('a same-day booking with another amount is a mismatch, not two orphans',
        (await tally('MISMATCH')) === 1)
    check('a booking only in the app is marked as such', (await tally('EXTRA')) === 1)
    check('bookings only on the statement are marked as missing', (await tally('MISSING')) === 2)

    const mismatch = page.locator('[data-diff="MISMATCH"]')
    check('the mismatch names the real amount beside the entered one',
        (await mismatch.innerText()).includes('1,080'),
        (await mismatch.innerText()).replace(/\s+/g, ' '))

    // Statements overlap: the same booking in two files must be counted once.
    check('a booking present in both statements is counted once',
        (await page.locator('.diff-row').count()) === 6,
        String(await page.locator('.diff-row').count()))

    const balance = (await page.locator('.balance').innerText()).replace(/\s+/g, ' ')
    check('points paid are added back, so the balances can be compared',
        balance.includes('+100') && balance.includes('46,640'), balance)
    check('and the saving is broken down by month',
        (await page.locator('.savings').innerText()).includes('02.2024'))

    await page.locator('.diff-row').first().click()
    check('a row can be ticked off', (await page.locator('.diff-row.is-resolved').count()) === 1)

    // Language and theme are the layout's now, not each page's.
    await page.selectOption('#lang-select', 'ja')
    check('the page follows the language without a reload',
        (await page.locator('h1').innerText()).includes('トランザクション'),
        await page.locator('h1').innerText())

    await page.selectOption('#lang-select', 'de')
    check('and back', (await page.locator('button.run').innerText()).trim() === 'Differ ausführen')

    await page.click('#theme-toggle')
    const dark = await page.evaluate(() => ({
        attr: document.documentElement.dataset.theme,
        klass: document.documentElement.classList.contains('dark'),
    }))
    check('the theme stamps both the attribute the tokens read and the class Tailwind reads',
        dark.attr === 'dark' && dark.klass === true, JSON.stringify(dark))
}
