import { Secret, TOTP } from 'otpauth'
import { signIn } from '../support/sign-in.mjs'

const STEP_MS = 30_000

const codeFor = (secret, offsetMs = 0) =>
    new TOTP({ algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(secret) })
        .generate({ timestamp: Date.now() + offsetMs })

/**
 * A used code cannot be replayed and the drift window is one step wide, so a secret yields
 * only two codes before real time has to pass. Waiting to the next boundary is the cheapest
 * way to get another - under 30 seconds, and only where a spec genuinely needs a third code.
 */
const waitForNextStep = () =>
    new Promise((resolve) => setTimeout(resolve, STEP_MS - (Date.now() % STEP_MS) + 1_000))

/**
 * Chromium can act as an authenticator, which is the only way to drive a passkey end to end:
 * the real thing asks the operating system and never answers a script.
 */
async function withVirtualAuthenticator(page) {
    const client = await page.context().newCDPSession(page)
    await client.send('WebAuthn.enable')
    const { authenticatorId } = await client.send('WebAuthn.addVirtualAuthenticator', {
        options: {
            protocol: 'ctap2',
            transport: 'internal',
            hasResidentKey: true,
            hasUserVerification: true,
            isUserVerified: true,
            automaticPresenceSimulation: true,
        },
    })
    return { client, authenticatorId }
}

const PASSWORD = 'ein-langes-passwort'
const NEW_PASSWORD = 'ein-anderes-langes-passwort'

const signInWith = async (page, password, code) => {
    await page.fill('input[type=password]', password)
    await page.fill('input[inputmode=numeric]', code)
    await page.click('button[type=submit]')
}

const signInWithRecovery = async (page, password, recoveryCode) => {
    await page.click('#toggle-recovery')
    await page.fill('input[type=password]', password)
    await page.fill('#recovery-code', recoveryCode)
    await page.click('button[type=submit]')
}

/** Managing the account: passkeys, recovery codes, the second factor and the password. */
export default async function ({ page, server, check }) {
    const { secret, recoveryCodes } = await signIn(page, server)
    const { client, authenticatorId } = await withVirtualAuthenticator(page)

    await page.click('a[href="/konto"]')
    await page.waitForSelector('#passkey-name')

    check('a fresh account lists no passkey', (await page.locator('.empty-note').count()) === 1)
    check('the sheet handed out at setup is accounted for',
        (await page.locator('#recovery-count').innerText()).includes('10'),
        await page.locator('#recovery-count').innerText())

    // --- Passkeys ---------------------------------------------------------
    await page.fill('#passkey-name', 'Testgerät')
    await page.click('#add-passkey')
    await page.waitForSelector('#passkey-table')
    check('a passkey can be registered and is listed under its name',
        (await page.locator('#passkey-table tbody tr').count()) === 1
        && (await page.locator('#passkey-table tbody td').first().innerText()) === 'Testgerät')

    const stored = await client.send('WebAuthn.getCredentials', { authenticatorId })
    check('the authenticator really holds a credential for this site',
        stored.credentials.length === 1)

    await page.click('#sign-out')
    await page.waitForURL('**/anmelden')
    await page.click('button:has-text("Passkey")')
    await page.waitForSelector('.dropzone')
    check('the registered passkey signs in without password or code', true)

    // --- Recovery codes ---------------------------------------------------
    await page.click('#sign-out')
    await page.waitForURL('**/anmelden')
    await signInWithRecovery(page, PASSWORD, recoveryCodes[0])
    // Waiting for the notice, not just the address: the route changes before it renders.
    await page.waitForSelector('#recovery-spent')
    check('a recovery code signs in when the authenticator is not at hand',
        (await page.locator('#recovery-spent').count()) === 1)
    check('and the page says how many are left',
        (await page.locator('#recovery-spent').innerText()).includes('9'),
        await page.locator('#recovery-spent').innerText())

    await page.fill('input[autocomplete=current-password] >> nth=1', PASSWORD)
    await page.fill('input[pattern="[0-9]{6}"] >> nth=1', codeFor(secret, STEP_MS))
    await page.click('#issue-codes')
    await page.waitForSelector('#fresh-codes')
    const reissued = await page.locator('#fresh-codes .code-sheet li').allInnerTexts()
    check('a new sheet can be issued and is shown once', reissued.length === 10)
    check('issuing a sheet resets the count',
        (await page.locator('#recovery-count').innerText()).includes('10 von 10'),
        await page.locator('#recovery-count').innerText())

    await page.click('#sign-out')
    await page.waitForURL('**/anmelden')
    await signInWithRecovery(page, PASSWORD, recoveryCodes[1])
    await page.waitForSelector('.form-error')
    check('a code from the replaced sheet no longer works', true)

    await page.fill('#recovery-code', reissued[0])
    await page.click('button[type=submit]')
    await page.waitForSelector('#recovery-spent')
    check('one from the new sheet does', true)

    await page.click('#sign-out')
    await page.waitForURL('**/anmelden')
    await signInWithRecovery(page, PASSWORD, reissued[0])
    await page.waitForSelector('.form-error')
    check('and it cannot be used a second time', true)

    await page.fill('#recovery-code', reissued[1])
    await page.click('button[type=submit]')
    await page.waitForSelector('#recovery-spent')

    // --- Replacing the second factor --------------------------------------
    await page.fill('input[autocomplete=current-password] >> nth=2', PASSWORD)
    await page.click('#start-totp')
    await page.waitForSelector('.secret-code')

    const replacement = (await page.locator('.secret-code').innerText()).trim()
    check('replacing the second factor offers a new key', /^[A-Z2-7]{16,}$/.test(replacement))

    await page.fill('#totp-confirm-code', '000000')
    await page.click('button:has-text("Wechsel bestätigen")')
    await page.waitForSelector('.form-error')
    check('a wrong code leaves the old authenticator in charge', true)

    await page.fill('#totp-confirm-code', codeFor(replacement))
    await page.click('button:has-text("Wechsel bestätigen")')
    await page.waitForSelector('.done-note')

    await page.click('#sign-out')
    await page.waitForURL('**/anmelden')
    await signInWith(page, PASSWORD, codeFor(secret, STEP_MS))
    await page.waitForSelector('.form-error')
    check('the replaced authenticator stops working once the new one is confirmed', true)

    await signInWith(page, PASSWORD, codeFor(replacement, STEP_MS))
    await page.waitForSelector('.dropzone')
    check('and the new one takes over', true)

    // --- Password ---------------------------------------------------------
    await page.click('a[href="/konto"]')
    await page.waitForSelector('#new-password')

    // The sign-in just above spent the step after the current one, so the next free code is
    // the one a step ahead - and the sign-ins below need a boundary to pass again.
    await waitForNextStep()
    await page.fill('input[autocomplete=current-password] >> nth=0', PASSWORD)
    await page.fill('#new-password', NEW_PASSWORD)
    await page.fill('input[pattern="[0-9]{6}"] >> nth=0', codeFor(replacement, STEP_MS))
    await page.click('button:has-text("Passwort ändern")')
    await page.waitForSelector('.done-note')
    check('the password can be changed and the page says so',
        (await page.locator('.done-note').innerText()).length > 0)

    await waitForNextStep()
    await page.click('#sign-out')
    await page.waitForURL('**/anmelden')
    await signInWith(page, PASSWORD, codeFor(replacement, STEP_MS))
    await page.waitForSelector('.form-error')
    check('the old password no longer works', true)

    await signInWith(page, NEW_PASSWORD, codeFor(replacement, STEP_MS))
    await page.waitForSelector('.dropzone')
    check('the new one does', true)

    // --- Removing the passkey again ---------------------------------------
    await page.click('a[href="/konto"]')
    await page.waitForSelector('#passkey-table')
    await page.click('[data-remove-passkey]')
    await page.waitForFunction(() => !document.querySelector('#passkey-table'))
    check('a passkey can be taken away again',
        (await page.locator('#passkey-table').count()) === 0)
}
