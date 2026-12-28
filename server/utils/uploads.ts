import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import type { StoredUpload, UploadSource } from '#shared/uploads'

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const ID_LENGTH = 16

const UPLOAD_ID_PATTERN = new RegExp(`^[a-f0-9]{${ID_LENGTH}}$`)

const uploadsPath = (file = '') => dataPath('uploads', file)

/**
 * Identity is the content hash, so re-uploading the same export does not pile up copies and a
 * file keeps its id however it was named. The name it arrived under is metadata only: exports
 * are called "export.csv" far too often to tell two files apart by it.
 */
export async function storeUpload(data: Buffer, originalName: string): Promise<StoredUpload> {
  if (data.byteLength === 0) {
    throw createError({ statusCode: 400, statusMessage: 'The file is empty' })
  }
  if (data.byteLength > MAX_UPLOAD_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'Files must be smaller than 10 MB' })
  }

  const text = data.toString('utf8')
  const source = detectSource(text)
  if (source === 'unknown') {
    throw createError({
      statusCode: 415,
      statusMessage: 'Not a My Expenses or PayPay export',
    })
  }

  const id = createHash('sha256').update(data).digest('hex').slice(0, ID_LENGTH)
  await refuseWhenFull(id, data.byteLength)
  const { rows, from, to } = summarise(text, source)

  const upload: StoredUpload = {
    id,
    source,
    label: buildLabel(source, from, to, rows),
    originalName: originalName.slice(0, 120),
    bytes: data.byteLength,
    rows,
    from,
    to,
    uploadedAt: new Date().toISOString(),
  }

  await mkdir(uploadsPath(), { recursive: true })
  await writeFile(uploadsPath(`${id}.csv`), data)
  await writeJsonFile(uploadsPath(`${id}.json`), upload)
  return upload
}

/**
 * Turns an upload away when the directory has no room for it. The per-file limit bounds one
 * request, not a session that keeps sending them, and the data directory also holds auth.json:
 * a full disk would lock the account out, not merely refuse the next export.
 *
 * An id already stored is let through whatever the total: identity is the content hash, so
 * sending the same export again overwrites its file and adds nothing.
 */
async function refuseWhenFull(id: string, incoming: number): Promise<void> {
  const limit = useRuntimeConfig().maxStoredBytes
  const stored = await listUploads()
  if (stored.some((upload) => upload.id === id)) return

  const used = stored.reduce((total, upload) => total + upload.bytes, 0)
  if (used + incoming > limit) {
    throw createError({
      statusCode: 507,
      statusMessage: 'No room left for another export, delete one first',
    })
  }
}

export async function listUploads(): Promise<StoredUpload[]> {
  let names: string[]
  try {
    names = await readdir(uploadsPath())
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }

  const uploads = await Promise.all(
    names
      .filter((name) => name.endsWith('.json'))
      .map((name) => readJsonFile<StoredUpload>(uploadsPath(name))),
  )
  return uploads
    .filter((upload): upload is StoredUpload => Boolean(upload))
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
}

export async function readUpload(id: string): Promise<{ meta: StoredUpload; content: string }> {
  const meta = await readJsonFile<StoredUpload>(uploadsPath(`${requireId(id)}.json`))
  if (!meta) throw createError({ statusCode: 404, statusMessage: 'No such file' })
  return { meta, content: await readFile(uploadsPath(`${meta.id}.csv`), 'utf8') }
}

export async function deleteUpload(id: string): Promise<void> {
  const safeId = requireId(id)
  const meta = await readJsonFile<StoredUpload>(uploadsPath(`${safeId}.json`))
  if (!meta) throw createError({ statusCode: 404, statusMessage: 'No such file' })

  await rm(uploadsPath(`${safeId}.csv`), { force: true })
  await rm(uploadsPath(`${safeId}.json`), { force: true })
}

/** Ids come from the URL, so they are checked before they ever reach a path. */
function requireId(id: string | undefined): string {
  if (!id || !UPLOAD_ID_PATTERN.test(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid file id' })
  }
  return id
}

function detectSource(text: string): UploadSource {
  const header = (text.split(/\r?\n/, 1)[0] ?? '').toLowerCase()
  if (header.includes('date & time') && header.includes('amount outgoing')) return 'paypay'

  const hasDate = /\bdate\b|datum/.test(header)
  const hasAmount = /income|expense|amount|betrag/.test(header)
  return hasDate && hasAmount ? 'my-expenses' : 'unknown'
}

/** Counts the rows and finds the period they span, which is what names the file. */
function summarise(text: string, source: UploadSource) {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0)
  const header = lines.shift()
  if (!header) return { rows: 0 }

  const delimiter = header.includes(';') ? ';' : ','
  const columns = header.split(delimiter).map((name) => name.trim().toLowerCase())
  const dateColumn = columns.findIndex((name) =>
    source === 'paypay' ? name.includes('date & time') : /\bdate\b|datum/.test(name),
  )
  if (dateColumn === -1) return { rows: lines.length }

  const days = lines
    .map((line) => parseDay(line.split(delimiter)[dateColumn]))
    .filter((day): day is string => Boolean(day))
    .sort()

  return { rows: lines.length, from: days[0], to: days.at(-1) }
}

/** Accepts the shapes both exports use and returns a sortable YYYY-MM-DD. */
function parseDay(value: string | undefined): string | undefined {
  const text = (value ?? '').trim().split(' ')[0] ?? ''
  const parts = text.split(/[./-]/)
  if (parts.length !== 3 || parts.some((part) => !part)) return undefined

  let [day, month, year] = parts as [string, string, string]
  if (day.length === 4) [year, month, day] = parts as [string, string, string]
  if (year.length === 2) year = `20${year}`
  if (!/^\d{4}$/.test(year)) return undefined

  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
}

function buildLabel(source: UploadSource, from: string | undefined, to: string | undefined, rows: number) {
  const period = from && to ? (from === to ? from : `${from}_${to}`) : 'no-date'
  return `${source}_${period}_${rows}`
}
