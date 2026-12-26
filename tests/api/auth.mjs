import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Secret, TOTP } from 'otpauth'

const codeFor = (secret, offsetMs = 0) =>
    new TOTP({
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: Secret.fromBase32(secret),
    }).generate({ timestamp: Date.now() + offsetMs })

export default async function ({ server, client, check }) {
    const call = client

    check('the health check answers without a session',
        (await call('/api/health')).status === 200)

    check('a protected route is refused without a session',
        (await call('/api/uploads')).status === 401)

    const before = await call('/api/auth/status')
    check('the status says the account is not set up yet',
        before.data.setUp === false && before.data.setupOpen === true,
        JSON.stringify(before.data))

    // --- Setup ------------------------------------------------------------
    const wrongToken = await call('/api/auth/setup', {
        method: 'POST', body: { token: 'nope', password: 'ein-langes-passwort' },
    })
    check('setup refuses a wrong token', wrongToken.status === 403)

    const shortPassword = await call('/api/auth/setup', {
        method: 'POST', body: { token: server.setupToken, password: 'kurz' },
    })
    check('setup refuses a short password', shortPassword.status === 400)

    const setup = await call('/api/auth/setup', {
        method: 'POST', body: { token: server.setupToken, password: 'ein-langes-passwort' },
    })
    check('setup hands back a secret to scan',
        setup.status === 200 && setup.data.otpauthUri.startsWith('otpauth://totp/'))

    const stillClosed = await call('/api/uploads')
    check('an unconfirmed account cannot reach anything', stillClosed.status === 401)

    const code = codeFor(setup.data.secret)
    const confirmed = await call('/api/auth/setup-confirm', {
        method: 'POST', body: { token: server.setupToken, code },
    })
    check('confirming the authenticator opens the account and signs in',
        confirmed.status === 200 && (await call('/api/auth/status')).data.signedIn === true)

    check('and the protected route now answers',
        (await call('/api/uploads')).status === 200)

    check('setup cannot be run a second time',
        (await call('/api/auth/setup', {
            method: 'POST', body: { token: server.setupToken, password: 'ein-anderes-passwort' },
        })).status === 409)

    // --- Credentials on disk ---------------------------------------------
    const stored = JSON.parse(readFileSync(join(server.dataDir, 'auth.json'), 'utf8'))
    check('the password is stored as a scrypt hash, never in the clear',
        stored.passwordHash.startsWith('scrypt$') &&
        !JSON.stringify(stored).includes('ein-langes-passwort'))
    check('the confirmed step is recorded, which is what blocks a replay',
        stored.totp.confirmed === true && typeof stored.totp.lastUsedStep === 'number')

    // --- Sign-in ----------------------------------------------------------
    await call('/api/auth/logout', { method: 'POST' })
    check('signing out ends the session',
        (await call('/api/uploads')).status === 401)

    const replay = await call('/api/auth/login', {
        method: 'POST', body: { password: 'ein-langes-passwort', code },
    })
    check('a code that was already used is refused', replay.status === 401)

    // One step ahead: inside the drift window, but a different step from the used one.
    const next = codeFor(setup.data.secret, 30_000)

    const farFuture = await call('/api/auth/login', {
        method: 'POST', body: { password: 'ein-langes-passwort', code: codeFor(setup.data.secret, 300_000) },
    })
    check('a code from far outside the drift window is refused', farFuture.status === 401)

    const wrongPassword = await call('/api/auth/login', {
        method: 'POST', body: { password: 'falsch', code: next },
    })
    check('a wrong password with a valid code is refused', wrongPassword.status === 401)
    check('and the message does not say which of the two was wrong',
        /password or code/i.test(wrongPassword.data.statusMessage), wrongPassword.data.statusMessage)

    const signedIn = await call('/api/auth/login', {
        method: 'POST', body: { password: 'ein-langes-passwort', code: next },
    })
    check('password and a fresh code sign in', signedIn.status === 200)
    check('the session reaches protected routes again',
        (await call('/api/uploads')).status === 200)

    // --- Passkeys ---------------------------------------------------------
    const options = await call('/api/passkeys/options', { method: 'POST' })
    check('registering a passkey offers options bound to this origin',
        options.status === 200 &&
        options.data.options.rp.id === new URL(server.base).hostname &&
        typeof options.data.challengeId === 'string',
        options.data?.options?.rp?.id)

    check('a sign-in by passkey is refused while none is registered',
        (await call('/api/auth/passkey-options', { method: 'POST' })).status === 409)

    check('deleting a passkey that does not exist answers 404',
        (await call('/api/passkeys/does-not-exist', { method: 'DELETE' })).status === 404)
}
