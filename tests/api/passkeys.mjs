import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Secret, TOTP } from 'otpauth'

import { createClient, startAppServer } from '../support/app-server.mjs'

const PASSWORD = 'ein-langes-passwort'
const EXPIRED_MESSAGE = 'The passkey request expired, try again'

const codeFor = (secret, offsetMs = 0) =>
    new TOTP({ algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(secret) })
        .generate({ timestamp: Date.now() + offsetMs })

/**
 * A passkey exchange spans two requests, and the deployment may answer the second one from
 * another application process or after an idle stop. A restart stands in for both here: it is
 * the only way to prove from outside that the challenge does not live in the first process.
 */
export default async function spec({ server, client, check }) {
    const { data: setup } = await client('/api/auth/setup', {
        method: 'POST',
        body: { token: server.setupToken, password: PASSWORD },
    })
    await client('/api/auth/setup-confirm', {
        method: 'POST',
        body: { token: server.setupToken, code: codeFor(setup.secret) },
    })

    const options = await client('/api/passkeys/options', { method: 'POST' })
    check('registering a passkey hands out a challenge id',
        options.status === 200 && typeof options.data.challengeId === 'string',
        JSON.stringify(options.data))

    check('and the relying party is the server\'s own origin, not a request header',
        options.data.options.rp.id === new URL(server.base).hostname,
        options.data?.options?.rp?.id)

    await server.stop({ keepData: true })
    const restarted = await startAppServer({ dataDir: server.dataDir })
    try {
        // The restarted process seals cookies with a new password, so the session is built
        // again; only the challenge is supposed to have survived.
        const call = createClient(restarted.base)
        const signedIn = await call('/api/auth/login', {
            method: 'POST',
            body: { password: PASSWORD, code: codeFor(setup.secret, 30_000) },
        })
        check('the account signs in again after the restart', signedIn.status === 200,
            JSON.stringify(signedIn.data))

        // A response the authenticator never produced cannot verify; what matters is which
        // step it fails at. Reaching verification at all means the challenge was found.
        const bogusResponse = {
            id: 'not-a-real-credential',
            rawId: 'not-a-real-credential',
            type: 'public-key',
            clientExtensionResults: {},
            response: { clientDataJSON: '', attestationObject: '' },
        }

        // Every field the route asks for is present, but none of it decodes. The library
        // throws on that rather than reporting an unverified result, and the throw belongs to
        // the caller's input: a 5xx here would hide it among the server's own failures.
        const malformedResponse = {
            id: 'not-a-real-credential',
            rawId: 'not-a-real-credential',
            type: 'public-key',
            clientExtensionResults: {},
            response: { clientDataJSON: 'not-base64', attestationObject: 'not-base64' },
        }

        const freshChallenge = await call('/api/passkeys/options', { method: 'POST' })
        const malformedRegistration = await call('/api/passkeys', {
            method: 'POST',
            body: { challengeId: freshChallenge.data.challengeId, response: malformedResponse },
        })
        check('an unusable registration response is turned away as the caller\'s error',
            malformedRegistration.status >= 400 && malformedRegistration.status < 500,
            `${malformedRegistration.status} ${JSON.stringify(malformedRegistration.data)}`)

        // Signing in only reaches verification once a passkey with that id is on file. No
        // authenticator can be driven from here, so the entry is seeded on disk; the route
        // reads the file per call, and the public key only has to be the wrong one.
        const authPath = join(server.dataDir, 'auth.json')
        const stored = JSON.parse(readFileSync(authPath, 'utf8'))
        stored.passkeys.push({
            id: malformedResponse.id,
            publicKey: Buffer.alloc(32).toString('base64url'),
            counter: 0,
            name: 'Seeded',
            createdAt: new Date().toISOString(),
        })
        writeFileSync(authPath, JSON.stringify(stored, null, 2))

        const loginChallenge = await call('/api/auth/passkey-options', { method: 'POST' })
        const malformedLogin = await call('/api/auth/passkey-login', {
            method: 'POST',
            body: { challengeId: loginChallenge.data.challengeId, response: malformedResponse },
        })
        check('and so is an unusable sign-in response',
            malformedLogin.status >= 400 && malformedLogin.status < 500,
            `${malformedLogin.status} ${JSON.stringify(malformedLogin.data)}`)

        const survived = await call('/api/passkeys', {
            method: 'POST',
            body: { challengeId: options.data.challengeId, response: bogusResponse },
        })
        check('a challenge from before the restart is still found',
            survived.data?.statusMessage !== EXPIRED_MESSAGE,
            `${survived.status} ${JSON.stringify(survived.data)}`)

        const unknown = await call('/api/passkeys', {
            method: 'POST',
            body: { challengeId: randomUUID(), response: bogusResponse },
        })
        check('while an id no exchange ever handed out is turned away as expired',
            unknown.status === 400 && unknown.data.statusMessage === EXPIRED_MESSAGE,
            `${unknown.status} ${JSON.stringify(unknown.data)}`)

        const reused = await call('/api/passkeys', {
            method: 'POST',
            body: { challengeId: options.data.challengeId, response: bogusResponse },
        })
        check('and a challenge answers exactly one request, across the restart as well',
            reused.status === 400 && reused.data.statusMessage === EXPIRED_MESSAGE,
            `${reused.status} ${JSON.stringify(reused.data)}`)
    } finally {
        await restarted.stop()
    }
}
