import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { Secret, TOTP } from 'otpauth'

function formData(name, content, type = 'text/csv') {
    const body = new FormData()
    body.append('file', new Blob([content], { type }), name)
    return body
}

export default async function ({ server, client, fixtures, check }) {
    const call = client

    // Sign in first: nothing below is reachable otherwise, which the auth spec proves.
    const setup = await call('/api/auth/setup', {
        method: 'POST', body: { token: server.setupToken, password: 'ein-langes-passwort' },
    })
    const code = new TOTP({
        algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(setup.data.secret),
    }).generate()
    await call('/api/auth/setup-confirm', { method: 'POST', body: { token: server.setupToken, code } })

    const myExpenses = readFileSync(join(fixtures, 'my-expenses.csv'), 'utf8')
    const paypay = readFileSync(join(fixtures, 'paypay-statement.csv'), 'utf8')

    const stored = await call('/api/uploads', {
        method: 'POST', form: formData('my-expenses.csv', myExpenses),
    })
    check('an export is stored and summarised from its contents',
        stored.status === 200 &&
        stored.data.source === 'my-expenses' &&
        stored.data.rows === 19 &&
        stored.data.from === '2024-01-15' &&
        stored.data.to === '2025-03-30',
        JSON.stringify(stored.data?.label))

    check('the label names source, period and row count, not the file name',
        stored.data.label === 'my-expenses_2024-01-15_2025-03-30_19' &&
        stored.data.originalName === 'my-expenses.csv',
        stored.data.label)

    // Identity is the content, so the same export under another name is the same file.
    const again = await call('/api/uploads', {
        method: 'POST', form: formData('ganz-anderer-name.csv', myExpenses),
    })
    check('the same contents under another name keep the same id',
        again.data.id === stored.data.id, `${stored.data.id} / ${again.data.id}`)
    check('and are stored once, not twice',
        readdirSync(join(server.dataDir, 'uploads')).filter((f) => f.endsWith('.csv')).length === 1)

    const second = await call('/api/uploads', {
        method: 'POST', form: formData('paypay.csv', paypay),
    })
    check('a PayPay statement is recognised as its own source',
        second.data.source === 'paypay' && second.data.id !== stored.data.id,
        second.data.label)

    check('a file that is neither is refused',
        (await call('/api/uploads', { method: 'POST', form: formData('fremd.csv', 'a,b\n1,2\n') }))
            .status === 415)
    check('an empty file is refused',
        (await call('/api/uploads', { method: 'POST', form: formData('leer.csv', '') })).status === 400)

    const list = await call('/api/uploads')
    check('both files are listed, newest first',
        list.data.length === 2 && list.data[0].id === second.data.id,
        list.data.map((u) => u.label).join(' | '))

    const content = await call(`/api/uploads/${stored.data.id}`)
    check('the stored content comes back unchanged',
        content.data.content === myExpenses)

    // Ids reach the filesystem, so they are checked before they are used as a path.
    for (const bad of ['../auth', '../../auth', 'nothex', 'f27c908b18ed311cf27c908b18ed311c', 'f27c908b18ed311c.json']) {
        check(`an id like "${bad}" is refused`,
            (await call(`/api/uploads/${encodeURIComponent(bad)}`)).status === 400, bad)
    }

    // A bare ".." is not a route and never reaches the handler; what matters is that it
    // yields no file either way.
    const walkedUp = await call('/api/uploads/..')
    check('walking up out of the directory yields no file',
        walkedUp.status === 404 &&
        typeof walkedUp.data?.content !== 'string' &&
        !String(walkedUp.data ?? '').includes('Payee/Payer'),
        `HTTP ${walkedUp.status}`)

    check('an unknown API path answers 404 rather than the page',
        (await call('/api/gibtsnicht')).status === 404)

    check('deleting removes the file',
        (await call(`/api/uploads/${stored.data.id}`, { method: 'DELETE' })).status === 200 &&
        (await call(`/api/uploads/${stored.data.id}`)).status === 404)
    check('and takes its content with it',
        readdirSync(join(server.dataDir, 'uploads')).filter((f) => f.startsWith(stored.data.id))
            .length === 0)
    check('deleting it again answers 404',
        (await call(`/api/uploads/${stored.data.id}`, { method: 'DELETE' })).status === 404)
    check('the other file is untouched',
        (await call('/api/uploads')).data.length === 1)
}
