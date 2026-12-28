import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

/**
 * Everything written at runtime lives in one directory outside the build
 * (`NUXT_DATA_DIR`), so a delivery replaces the code without touching credentials
 * or uploaded exports.
 */
export function dataPath(...segments: string[]): string {
  return resolve(process.cwd(), useRuntimeConfig().dataDir, ...segments)
}

export async function readJsonFile<T>(path: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined
    }
    throw error
  }
}

/** Writes to a temporary file first, so a crash mid-write never leaves a truncated file behind. */
export async function writeJsonFile(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const temporaryPath = `${path}.${process.pid}.tmp`
  await writeFile(temporaryPath, JSON.stringify(value, null, 2))
  await rename(temporaryPath, path)
}
