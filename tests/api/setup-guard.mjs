import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Secret, TOTP } from 'otpauth'

import { createClient, startAppServer } from '../support/app-server.mjs'

const PASSWORD = 'ein-langes-passwort'
const ATTEMPTS = 12

const codeFor = (secret) =>
    new TOTP({ algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(secret) })
        .generate()

const sourceOf = (path) =>
    readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8')

/** Calls `attempt` until it answers 429, or gives up after enough tries to prove it never will. */
async function untilBlocked(attempt) {
    for (let tries = 0; tries < ATTEMPTS; tries++) {
        const response = await attempt()
        if (response.status === 429) return response
    }
    return null
}

/**
 * The setup pair hands out a session and the recovery codes while the account has no owner
 * yet, so both routes have to be as hard to guess at as the sign-in is.
 */
export default async function spec({ client, check }) {
    // --- The setup token cannot be guessed at freely -----------------------
    const blockedToken = await untilBlocked(() => client('/api/auth/setup', {
        method: 'POST', body: { token: 'falsches-token', password: PASSWORD },
    }))
    check('repeated wrong setup tokens are turned away', blockedToken !== null,
        blockedToken ? String(blockedToken.status) : 'never blocked')

    // A timing measurement over a network hop is too noisy to assert on, so what is checked is
    // that the comparison itself cannot be the character-by-character one it used to be.
    const compared = ['server/api/auth/setup.post.ts', 'server/api/auth/setup-confirm.post.ts']
        .map(sourceOf)
    check('and the token is compared in constant time, not character by character',
        compared.every((source) =>
            source.includes('secretsMatch(body.token ?? \'\', setupToken)') &&
            !/body\.token\s*[!=]==/.test(source)))

    // --- Confirming takes the same token, and is slowed down too -----------
    // On its own server, with its own data directory: the loop above left the first server's
    // bucket blocked, and both routes share that bucket.
    const fresh = await startAppServer()
    const call = createClient(fresh.base)
    try {
        const { data } = await call('/api/auth/setup', {
            method: 'POST', body: { token: fresh.setupToken, password: PASSWORD },
        })

        const withoutToken = await call('/api/auth/setup-confirm', {
            method: 'POST', body: { code: codeFor(data.secret) },
        })
        check('confirming without the setup token is refused', withoutToken.status === 403,
            String(withoutToken.status))
        check('and hands out no session', (await call('/api/auth/status')).data.signedIn === false)
        check('so nothing behind the sign-in opens up',
            (await call('/api/uploads')).status === 401)

        const blockedCode = await untilBlocked(() => call('/api/auth/setup-confirm', {
            method: 'POST', body: { token: fresh.setupToken, code: '000000' },
        }))
        check('repeated wrong confirmation codes are turned away', blockedCode !== null,
            blockedCode ? String(blockedCode.status) : 'never blocked')

        // The block covers the right code as well, which is what stops someone sitting out the
        // three codes a window holds valid.
        const afterBlock = await call('/api/auth/setup-confirm', {
            method: 'POST', body: { token: fresh.setupToken, code: codeFor(data.secret) },
        })
        check('and the block holds for a correct code as well', afterBlock.status === 429,
            String(afterBlock.status))
    } finally {
        await fresh.stop()
    }
}
