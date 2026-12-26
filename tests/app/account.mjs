import { join } from 'node:path'
import { Secret, TOTP } from 'otpauth'

/**
 * The whole run takes well under a step, and the code used at setup cannot be replayed, so
 * signing in later asks for the next step's code - still inside the drift window.
 */
const codeFor = (secret, offsetMs = 0) =>
    new TOTP({ algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(secret) })
        .generate({ timestamp: Date.now() + offsetMs })

/** The whole way in and back out, through the pages a person actually uses. */
export default async function ({ page, server, fixtures, check }) {
    await page.goto(`${server.base}/`, { waitUntil: 'networkidle' })
    check('without an account every page leads to the setup',
        new URL(page.url()).pathname === '/einrichten', new URL(page.url()).pathname)

    await page.fill('input[type=password] >> nth=0', server.setupToken)
    await page.fill('input[type=password] >> nth=1', 'ein-langes-passwort')
    await page.click('button[type=submit]')
    await page.waitForSelector('.secret-code')

    const secret = (await page.locator('.secret-code').innerText()).trim()
    check('the setup hands over a key to scan', /^[A-Z2-7]{16,}$/.test(secret), secret.slice(0, 10))

    await page.fill('input[inputmode=numeric]', '000000')
    await page.click('button[type=submit]')
    await page.waitForSelector('.form-error')
    check('a wrong code is refused and said so',
        (await page.locator('.form-error').innerText()).length > 0,
        await page.locator('.form-error').innerText())

    await page.fill('input[inputmode=numeric]', codeFor(secret))
    await page.click('button[type=submit]')

    // The account is only reachable past the one screen the recovery codes ever appear on.
    await page.waitForSelector('#setup-codes')
    const recoveryCodes = await page.locator('#setup-codes .code-sheet li').allInnerTexts()
    check('setting up hands over a sheet of recovery codes',
        recoveryCodes.length === 10 && recoveryCodes.every((code) => /^[0-9A-Z]{5}-[0-9A-Z]{5}$/.test(code)),
        recoveryCodes[0])
    check('no code of the sheet repeats', new Set(recoveryCodes).size === recoveryCodes.length)
    check('the codes avoid the letters that are misread off paper',
        recoveryCodes.every((code) => !/[ILOU]/.test(code)))

    await page.click('#codes-noted')
    await page.waitForSelector('.dropzone')
    check('the right code opens the account and lands on the files', true)

    // --- Files ------------------------------------------------------------
    check('an empty store says so, rather than showing an empty table',
        (await page.locator('.empty-note').count()) === 1)

    await page.setInputFiles('#file-input', join(fixtures, 'my-expenses.csv'))
    await page.waitForSelector('.data-table tbody tr')
    const row = (await page.locator('.data-table tbody tr').first().innerText()).replace(/\s+/g, ' ')
    check('the stored file is listed by what is in it',
        row.includes('my-expenses_2024-01-15_2025-03-30_19') &&
        row.includes('My Expenses') && row.includes('19'),
        row.trim())
    check('and keeps the name it arrived under beside it',
        row.includes('my-expenses.csv'))

    page.on('dialog', (dialog) => dialog.accept())
    await page.click('.button-danger')
    await page.waitForSelector('.empty-note')
    check('deleting removes it from the list',
        (await page.locator('.data-table tbody tr').count()) === 0)

    // The frame around the pages follows the language, not only the pages themselves.
    await page.selectOption('#lang-select', 'de')
    await page.waitForFunction(() =>
        document.querySelector('#sign-out')?.textContent?.trim() === 'Abmelden')
    check('the navigation is translated along with the pages',
        (await page.locator('.nav-links a').first().innerText()) === 'Dateien',
        await page.locator('.nav-links a').first().innerText())

    // --- Sign out and back in --------------------------------------------
    await page.click('#sign-out')
    await page.waitForURL('**/anmelden')
    check('signing out leads to the sign-in page',
        new URL(page.url()).pathname === '/anmelden')

    await page.goto(`${server.base}/`, { waitUntil: 'networkidle' })
    check('and the files cannot be reached by typing the address',
        new URL(page.url()).pathname === '/anmelden', new URL(page.url()).pathname)

    await page.fill('input[type=password]', 'falsches-passwort')
    await page.fill('input[inputmode=numeric]', codeFor(secret, 30_000))
    await page.click('button[type=submit]')
    await page.waitForSelector('.form-error')
    check('a wrong password is refused', (await page.locator('.form-error').count()) === 1)

    await page.fill('input[type=password]', 'ein-langes-passwort')
    await page.fill('input[inputmode=numeric]', codeFor(secret, 30_000))
    await page.click('button[type=submit]')
    await page.waitForSelector('.dropzone')
    check('the right one signs back in', true)

    // The code just used is now spent: the same one cannot sign in again.
    await page.click('#sign-out')
    await page.waitForURL('**/anmelden')
    await page.fill('input[type=password]', 'ein-langes-passwort')
    await page.fill('input[inputmode=numeric]', codeFor(secret, 30_000))
    await page.click('button[type=submit]')
    await page.waitForSelector('.form-error')
    check('a code that was already used cannot sign in again',
        new URL(page.url()).pathname === '/anmelden',
        await page.locator('.form-error').innerText())
}
