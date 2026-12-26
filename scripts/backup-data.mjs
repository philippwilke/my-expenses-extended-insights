/*
 * Copies the data directory - the account, the stored exports, the cached rates - into a dated
 * archive. Nothing in it is in the repository and nothing is rebuilt by a delivery, so this is
 * the only copy there is:
 *
 *   node scripts/backup-data.mjs                      # from .data, into backups/
 *   node scripts/backup-data.mjs /path/to/data /tmp   # or anywhere else
 *
 * Restore with scripts/restore-data.mjs. On the server the directory is ../data beside the
 * release (docs/deployment.md), and the archive belongs somewhere the delivery cannot reach.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [source = '.data', target = 'backups'] = process.argv.slice(2)

const dataDir = path.resolve(source)
if (!fs.existsSync(dataDir)) {
    console.error(`No data directory at ${dataDir}`)
    process.exit(1)
}

// A colon in a filename is legal but awkward over scp and on other systems.
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const archive = path.resolve(target, `data-${stamp}.tar.gz`)
fs.mkdirSync(path.dirname(archive), { recursive: true })

/*
 * The rate cache is left out: every file in it can be fetched again, and it is the one part
 * that grows without bound. The rate-limit counters are left out for the same reason - they
 * describe the last quarter hour, not the account.
 */
execFileSync('tar', [
    '--create', '--gzip',
    '--exclude=rates', '--exclude=rate-limits.json', '--exclude=webauthn-challenges.json',
    '--file', archive,
    '--directory', dataDir,
    '.',
], { stdio: 'inherit' })

const { size } = fs.statSync(archive)
console.log(`${archive} (${(size / 1024).toFixed(1)} KB)`)
