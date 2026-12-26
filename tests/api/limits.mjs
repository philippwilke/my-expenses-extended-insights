import { Secret, TOTP } from 'otpauth'
import { createClient, startAppServer } from '../support/app-server.mjs'

const PASSWORD = 'ein-langes-passwort'

const codeFor = (secret) =>
    new TOTP({ algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(secret) })
        .generate()

/** Everything that has to hold across a restart, because the process is not where it lives. */
export default async function spec({ server, client, check }) {
    const { data } = await client('/api/auth/setup', {
        method: 'POST',
        body: { token: server.setupToken, password: PASSWORD },
    })
    await client('/api/auth/setup-confirm', {
        method: 'POST', body: { token: server.setupToken, code: codeFor(data.secret) },
    })

    const wrong = () => client('/api/auth/login', {
        method: 'POST',
        body: { password: 'falsch', code: '000000' },
    })

    let blocked = null
    for (let attempt = 0; attempt < 14 && !blocked; attempt++) {
        const response = await wrong()
        if (response.status === 429) blocked = response
    }

    check('repeated failures are eventually turned away', blocked !== null,
        blocked ? String(blocked.status) : 'never blocked')

    // The point of the file: a restart used to hand an attacker a clean slate. The runner
    // removes the directory when it stops this spec's server, so it is only kept until then.
    await server.stop({ keepData: true })
    const restarted = await startAppServer({ dataDir: server.dataDir })
    try {
        const afterRestart = await createClient(restarted.base)('/api/auth/login', {
            method: 'POST',
            body: { password: PASSWORD, code: '000000' },
        })
        check('and a restart does not clear the block', afterRestart.status === 429,
            String(afterRestart.status))
    } finally {
        await restarted.stop()
    }
}
