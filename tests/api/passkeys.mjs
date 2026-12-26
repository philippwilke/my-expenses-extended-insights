import { randomUUID } from 'node:crypto'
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
