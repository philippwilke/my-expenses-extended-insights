import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ROOT = new URL('../../', import.meta.url).pathname
const READY_TIMEOUT_MS = 30_000

// The build is the same for every spec, so it happens once and each spec gets its own
// server process and data directory on top of it.
let built = false

/**
 * A measured run (tests/run-with-coverage.mjs) sets NODE_V8_COVERAGE, which every child would
 * otherwise inherit. The build and the server are rolled-up bundles, so their dumps describe
 * the bundle rather than `server/`, and they are large: they would cost time and disk for a
 * number nothing reads.
 */
function withoutCoverage() {
    const environment = { ...process.env }
    delete environment.NODE_V8_COVERAGE
    return environment
}

/**
 * Builds the Nitro server once and starts it against a throwaway data directory, so the API
 * specs run against what a delivery would actually ship rather than a mock.
 */
export async function startAppServer({ setupToken = 'test-setup-token', dataDir: reuse, maxStoredBytes } = {}) {
    if (!built) {
        execFileSync('npx', ['nuxt', 'build'], { cwd: ROOT, stdio: 'pipe', env: withoutCoverage() })
        built = true
    }

    // A directory handed in belongs to the caller, who also clears it.
    const dataDir = reuse ?? mkdtempSync(join(tmpdir(), 'mxi-data-'))

    const child = spawn('node', ['.output/server/index.mjs'], {
        cwd: ROOT,
        stdio: 'pipe',
        env: {
            ...withoutCoverage(),
            // The operating system picks the port and the server reports it back. Picking one
            // here meant a stale server from an earlier spec could still hold it, and the
            // readiness check would then answer from that server's data instead of this one's.
            PORT: '0',
            NUXT_DATA_DIR: dataDir,
            NUXT_SESSION_PASSWORD: randomBytes(32).toString('base64url'),
            NUXT_SESSION_COOKIE_SECURE: 'false',
            NUXT_SETUP_TOKEN: setupToken,
            // Only set when a spec wants a limit it can actually reach; the real one is 200 MB.
            ...(maxStoredBytes === undefined ? {} : { NUXT_MAX_STORED_BYTES: String(maxStoredBytes) }),
        },
    })

    const port = await new Promise((resolve, reject) => {
        let output = ''

        // The host is whatever the server bound to - 0.0.0.0 here, "[::]" on a machine that
        // prefers IPv6 - so the port is read as the last number of the address, not by
        // assuming the host holds no colons of its own.
        const readPort = () => output.match(/Listening on https?:\/\/\S*:(\d+)/)?.[1]

        const timer = setTimeout(() => reject(new Error(
            `The app server did not report a port in time. It said: ${output.trim() || '(nothing)'}`,
        )), READY_TIMEOUT_MS)

        const onChunk = (chunk) => {
            output += chunk
            const found = readPort()
            if (!found) return
            clearTimeout(timer)
            child.stdout.off('data', onChunk)
            child.stderr.off('data', onChunk)
            resolve(Number(found))
        }

        child.stdout.on('data', onChunk)
        child.stderr.on('data', onChunk)
    })

    // localhost, not 127.0.0.1: WebAuthn derives its relying party from the hostname, and an
    // IP literal cannot be one, so passkeys are untestable against the numeric address.
    const base = `http://localhost:${port}`
    const deadline = Date.now() + READY_TIMEOUT_MS
    for (;;) {
        try {
            if ((await fetch(`${base}/api/health`)).ok) break
        } catch {
            if (Date.now() > deadline) throw new Error('The app server did not start in time')
            await new Promise((resolve) => setTimeout(resolve, 200))
        }
    }

    return {
        base,
        dataDir,
        setupToken,
        /** `keepData` leaves the directory behind, for a spec that restarts against it. */
        async stop({ keepData = false } = {}) {
            // Waited for, so a spec that starts the next server cannot race a dying one.
            // A second stop is a no-op: the exit event has already been and gone.
            if (child.exitCode === null && child.signalCode === null) {
                const exited = new Promise((resolve) => child.once('exit', resolve))
                child.kill()
                await exited
            }
            if (!reuse && !keepData) rmSync(dataDir, { recursive: true, force: true })
        },
    }
}

/** A tiny client that carries the session cookie the way a browser would. */
export function createClient(base) {
    let cookie = ''

    return async function call(path, { method = 'GET', body, form } = {}) {
        const headers = cookie ? { cookie } : {}
        if (body !== undefined) headers['content-type'] = 'application/json'

        const response = await fetch(`${base}${path}`, {
            method,
            headers,
            body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
        })

        const setCookie = response.headers.get('set-cookie')
        if (setCookie) cookie = setCookie.split(';')[0]

        const text = await response.text()
        let data
        try {
            data = text ? JSON.parse(text) : undefined
        } catch {
            data = text
        }
        return { status: response.status, data }
    }
}
