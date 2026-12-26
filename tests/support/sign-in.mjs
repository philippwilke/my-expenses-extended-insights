import { Secret, TOTP } from 'otpauth'

/**
 * Takes a fresh app through its one-time setup and leaves the browser signed in. Returns the
 * TOTP secret, so a spec can sign in again later - with the next step's code, since the one
 * used here is spent - and the recovery codes the setup issued, which are shown only once.
 */
export async function signIn(page, server, password = 'ein-langes-passwort') {
    await page.goto(`${server.base}/`, { waitUntil: 'networkidle' })
    await page.fill('input[type=password] >> nth=0', server.setupToken)
    await page.fill('input[type=password] >> nth=1', password)
    await page.click('button[type=submit]')
    await page.waitForSelector('.secret-code')

    const secret = (await page.locator('.secret-code').innerText()).trim()
    await page.fill('input[inputmode=numeric]', codeFor(secret))
    await page.click('button[type=submit]')

    await page.waitForSelector('#setup-codes')
    const recoveryCodes = await page.locator('#setup-codes .code-sheet li').allInnerTexts()
    await page.click('#codes-noted')
    await page.waitForSelector('.dropzone')

    return { secret, recoveryCodes }
}

export const codeFor = (secret, offsetMs = 0) =>
    new TOTP({ algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(secret) })
        .generate({ timestamp: Date.now() + offsetMs })

/** Stores fixtures through the files page and waits until all of them are listed. */
export async function storeUploads(page, paths) {
    const before = await page.locator('.data-table tbody tr').count()
    await page.setInputFiles('#file-input', paths)
    await page.waitForFunction(
        (expected) => document.querySelectorAll('.data-table tbody tr').length === expected,
        before + paths.length,
    )
}
