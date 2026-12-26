import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ROOT = new URL('../..', import.meta.url).pathname

/** A backup nobody has restored is a guess, so the round trip is what this checks. */
export default function ({ check }) {
    const work = mkdtempSync(join(tmpdir(), 'mxi-backup-'))
    const dataDir = join(work, 'data')
    const archives = join(work, 'archives')

    try {
        mkdirSync(join(dataDir, 'uploads'), { recursive: true })
        mkdirSync(join(dataDir, 'rates'), { recursive: true })
        writeFileSync(join(dataDir, 'auth.json'), '{"passwordHash":"scrypt$x"}')
        writeFileSync(join(dataDir, 'rate-limits.json'), '{"login:1.2.3.4":{"count":9}}')
        writeFileSync(join(dataDir, 'uploads', 'abc123.csv'), 'Date,Amount\n15.01.24,-12.50\n')
        writeFileSync(join(dataDir, 'rates', '2024-01.json'), '{"JPY":160}')

        execFileSync('node', [join(ROOT, 'scripts/backup-data.mjs'), dataDir, archives],
            { stdio: 'pipe' })

        const archive = join(archives,
            execFileSync('ls', [archives]).toString().trim().split('\n')[0])
        check('a backup is written', existsSync(archive))

        // What a delivery wipes is exactly what has to come back.
        rmSync(dataDir, { recursive: true, force: true })
        execFileSync('node', [join(ROOT, 'scripts/restore-data.mjs'), archive, dataDir],
            { stdio: 'pipe' })

        check('the account comes back',
            readFileSync(join(dataDir, 'auth.json'), 'utf8').includes('scrypt$x'))
        check('and so does a stored export, byte for byte',
            readFileSync(join(dataDir, 'uploads', 'abc123.csv'), 'utf8')
                === 'Date,Amount\n15.01.24,-12.50\n')

        check('the rate cache is left out, being fetchable again',
            !existsSync(join(dataDir, 'rates', '2024-01.json')))
        check('and so are the rate-limit counters, which describe the last quarter hour',
            !existsSync(join(dataDir, 'rate-limits.json')))
    } finally {
        rmSync(work, { recursive: true, force: true })
    }
}
