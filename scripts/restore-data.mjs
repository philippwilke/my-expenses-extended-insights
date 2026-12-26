/*
 * Puts an archive from scripts/backup-data.mjs back:
 *
 *   node scripts/restore-data.mjs backups/data-2026-01-05T09-30-00.tar.gz [.data]
 *
 * Stop the application first. The archive is unpacked over whatever is there, so a file it
 * does not carry - a stored export uploaded since - survives; one it does carry is replaced.
 * Deleting the directory beforehand is the way to get exactly the archive and nothing else.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [archivePath, target = '.data'] = process.argv.slice(2)

if (!archivePath) {
    console.error('Usage: node scripts/restore-data.mjs <archive.tar.gz> [data directory]')
    process.exit(1)
}

const archive = path.resolve(archivePath)
if (!fs.existsSync(archive)) {
    console.error(`No archive at ${archive}`)
    process.exit(1)
}

const dataDir = path.resolve(target)
fs.mkdirSync(dataDir, { recursive: true })

execFileSync('tar', ['--extract', '--gzip', '--file', archive, '--directory', dataDir],
    { stdio: 'inherit' })

console.log(`Restored ${archive} into ${dataDir}`)
