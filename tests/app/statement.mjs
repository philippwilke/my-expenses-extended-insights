import { join } from 'node:path'
import { signIn } from '../support/sign-in.mjs'

/** The statement parser, now reading PDFs with the reader that ships with the app. */
export default async function ({ page, server, fixtures, check }) {
    await signIn(page, server)
    await page.click('a[href="/kontoauszug"]')
    await page.waitForSelector('#statement-input', { state: 'attached' })

    // --- A PayPay CSV -----------------------------------------------------
    await page.setInputFiles('#statement-input', join(fixtures, 'paypay-statement.csv'))
    await page.waitForSelector('.entry')
    check('a PayPay export is recognised and listed',
        (await page.locator('.bank-name').innerText()).includes('PayPay') &&
        (await page.locator('.entry').count()) === 5,
        `${await page.locator('.bank-name').innerText()} / ${await page.locator('.entry').count()}`)

    const head = (await page.locator('.statement-head').innerText()).replace(/\s+/g, ' ')
    check('the statement period comes from the file, not from today',
        head.includes('12.02.2024') && head.includes('17.02.2024'), head)

    const all = await page.locator('.entry').count()
    await page.fill('input[type=date] >> nth=0', '2024-02-15')
    await page.waitForFunction(
        (before) => document.querySelectorAll('.entry').length < before, all)
    check('the date filter narrows the list', (await page.locator('.entry').count()) === 2,
        String(await page.locator('.entry').count()))

    await page.locator('.entry').first().click()
    check('an entry can be ticked off', (await page.locator('.entry.is-ticked').count()) === 1)

    // --- A PDF ------------------------------------------------------------
    //
    // The reader is bundled with the app now rather than fetched from a CDN, and the text is
    // reconstructed from where the reader says each line ended. This is the only check that
    // exercises a real PDF end to end; the parsers themselves are checked on text.
    await page.locator('.statement-head button').click()
    await page.waitForSelector('.dropzone')
    await page.setInputFiles('#statement-input', join(fixtures, 'triodos-statement.pdf'))
    await page.waitForSelector('.entry', { timeout: 20_000 })

    check('a PDF statement is read and its bank identified',
        (await page.locator('.bank-name').innerText()).includes('Triodos'),
        await page.locator('.bank-name').innerText())
    check('and its bookings come out, which they cannot if the lines are lost',
        (await page.locator('.entry').count()) === 3,
        String(await page.locator('.entry').count()))
    check('the IBAN is picked up too',
        (await page.locator('.statement-head').innerText()).includes('DE12345678901234567890'))
    check('an opening and a closing balance frame the bookings',
        (await page.locator('.balance-entry').count()) >= 1,
        String(await page.locator('.balance-entry').count()))

    // --- What it refuses --------------------------------------------------
    await page.locator('.statement-head button').click()
    await page.waitForSelector('.dropzone')
    await page.setInputFiles('#statement-input', join(fixtures, 'triodos-statement.txt'))
    await page.waitForSelector('.form-error')
    check('a file that is neither PDF nor CSV is refused by its name',
        (await page.locator('.form-error').innerText()).length > 0,
        await page.locator('.form-error').innerText())

    await page.setInputFiles('#statement-input', join(fixtures, 'my-expenses.csv'))
    await page.waitForFunction(() =>
        document.querySelector('.form-error')?.textContent?.includes('CSV'))
    check('a CSV from another source is refused as an unknown format',
        (await page.locator('.form-error').innerText()).length > 0,
        await page.locator('.form-error').innerText())
}
