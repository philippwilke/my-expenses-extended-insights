import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { largeExport } from '../fixtures/make-large-export.mjs'
import { signIn, storeUploads } from '../support/sign-in.mjs'

const ROWS = 8000
const PAGE_SIZE = 100

/** How the application behaves at the size a real archive reaches, not at the size of a fixture. */
export default async function ({ page, server, check }) {
    const workDir = mkdtempSync(join(tmpdir(), 'mxi-large-'))
    const file = join(workDir, 'large-export.csv')
    const exportCsv = largeExport(ROWS)
    writeFileSync(file, exportCsv)

    /**
     * The generator books a share of the rows in JPY, and a test run has no exchange rate key,
     * so those cannot be grouped and are left out of the grouped views. How many are left is
     * counted off the export itself rather than off the page: the generator is seeded, so it is
     * the same number on every run, and counting it here keeps the two independent.
     */
    const CURRENCY_COLUMN = 5
    const groupable = exportCsv.split('\n').slice(1).filter(Boolean)
        .filter((row) => row.split(',')[CURRENCY_COLUMN] === 'EUR').length

    try {
        await signIn(page, server)
        await storeUploads(page, [file])

        await page.click('a[href="/einblicke"]')
        await page.waitForSelector('#upload-section')
        await page.click('.picker-row')
        await page.waitForSelector('#dashboard-view')
        check('an export of eight thousand bookings opens', true)

        await page.click('[data-view="transactions"]')
        await page.waitForSelector('#tx-table')

        check('the export holds bookings that cannot be grouped, or the next check proves nothing',
            groupable > 0 && groupable < ROWS, `${groupable} of ${ROWS} in the base currency`)
        check('the count reports every groupable booking, filtered or not',
            (await page.locator('#tx-count').innerText()).includes(String(groupable)),
            await page.locator('#tx-count').innerText())

        // Rendering all of them costs about a second and fills the document with tens of
        // thousands of elements, which is what the pager exists to prevent.
        const rendered = await page.locator('#transactions-table-body tr').count()
        check('only one page of them reaches the document', rendered === PAGE_SIZE, String(rendered))

        const elements = await page.evaluate(() => document.querySelectorAll('*').length)
        check('so the document stays small', elements < 3000, String(elements))

        const firstOnPageOne = await page.locator('#transactions-table-body tr td').first().innerText()
        await page.click('#tx-pages button:nth-of-type(2)')
        await page.waitForFunction((before) =>
            document.querySelector('#transactions-table-body td')?.textContent?.trim() !== before,
        firstOnPageOne)
        check('the next page shows other rows', true)

        await page.fill('#transaction-search', 'Buchung 777')
        await page.waitForFunction(() =>
            document.querySelectorAll('#transactions-table-body tr').length < 100)
        check('searching narrows the whole set, not only the page',
            (await page.locator('#tx-count').innerText()).includes('1 '),
            await page.locator('#tx-count').innerText())

        await page.fill('#transaction-search', '')
        await page.waitForFunction(() =>
            document.querySelectorAll('#transactions-table-body tr').length === 100)
        check('clearing the search starts again at the first page',
            (await page.locator('#transactions-table-body td').first().innerText()) === firstOnPageOne)

        // The views that aggregate rather than list have to stay usable at this size too.
        for (const [view, marker] of [
            ['cashflow', '#cf-breakdown'],
            ['timeline', '#category-timeline-chart canvas'],
        ]) {
            await page.click(`[data-view="${view}"]`)
            await page.waitForSelector(marker)
        }
        check('the aggregating views still render at this size', true)
    } finally {
        rmSync(workDir, { recursive: true, force: true })
    }
}
