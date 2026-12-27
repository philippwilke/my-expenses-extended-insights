import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Secret, TOTP } from 'otpauth'

import { createClient, startAppServer } from '../support/app-server.mjs'

function formData(name, content) {
    const body = new FormData()
    body.append('file', new Blob([content], { type: 'text/csv' }), name)
    return body
}

/**
 * The per-file limit bounds one request, not a session that keeps sending them, so the
 * directory needs a ceiling of its own. This runs on a server of its own with a ceiling
 * small enough to reach: the real one is 200 MB.
 */
export default async function spec({ fixtures, check }) {
    const myExpenses = readFileSync(join(fixtures, 'my-expenses.csv'), 'utf8')
    const paypay = readFileSync(join(fixtures, 'paypay-statement.csv'), 'utf8')
    const room = Buffer.byteLength(myExpenses) + 50

    const server = await startAppServer({ maxStoredBytes: room })
    const call = createClient(server.base)
    try {
        const setup = await call('/api/auth/setup', {
            method: 'POST', body: { token: server.setupToken, password: 'ein-langes-passwort' },
        })
        const code = new TOTP({
            algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(setup.data.secret),
        }).generate()
        await call('/api/auth/setup-confirm', {
            method: 'POST', body: { token: server.setupToken, code },
        })

        const first = await call('/api/uploads', { method: 'POST', form: formData('a.csv', myExpenses) })
        check('the first export fits and is stored', first.status === 200, String(first.status))

        const second = await call('/api/uploads', { method: 'POST', form: formData('b.csv', paypay) })
        check('the next one has no room left and is turned away', second.status === 507,
            `${second.status} ${JSON.stringify(second.data)}`)

        const stored = await call('/api/uploads')
        check('and it really was not written', stored.data.length === 1,
            `${stored.data.length} stored`)

        // Identity is the content hash, so the same export again overwrites rather than adds.
        const again = await call('/api/uploads', { method: 'POST', form: formData('a.csv', myExpenses) })
        check('while sending a stored export again still works', again.status === 200,
            String(again.status))
        check('and does not multiply it', (await call('/api/uploads')).data.length === 1)
    } finally {
        await server.stop()
    }
}
