/*
 * Starts a packaged release the way Passenger does (`node app.js`, from another working
 * directory) with an empty data directory, and checks that /api/health reports the expected
 * version and that the sign-in page renders. The Package workflow runs it under every Node
 * version in deploy/node-majors.json before the package is attached to the release.
 *
 *   node scripts/smoke-release.mjs release/app 1.2.0
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

const [appArgument, expectedVersion] = process.argv.slice(2)
if (!appArgument || !expectedVersion) {
  console.error('Usage: smoke-release.mjs <release/app> <expected version>')
  process.exit(1)
}

const port = await new Promise((resolve, reject) => {
  const server = net.createServer()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => {
    const { port: free } = server.address()
    server.close(() => resolve(free))
  })
})

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mxi-smoke-'))
let output = ''
const app = spawn(process.execPath, [path.resolve(appArgument, 'app.js')], {
  cwd: os.tmpdir(),
  env: {
    ...process.env,
    PORT: String(port),
    NUXT_DATA_DIR: dataDir,
    NUXT_SESSION_PASSWORD: 'smoke-test-session-password-0123456789abcdef',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
app.stdout.on('data', (chunk) => (output += chunk))
app.stderr.on('data', (chunk) => (output += chunk))
let exited = false
app.on('exit', () => (exited = true))

async function check() {
  const deadline = Date.now() + 30_000
  let last = 'no answer from /api/health within 30 seconds'
  while (!exited && Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`)
      const body = await response.json()
      if (response.ok && body.version === expectedVersion) {
        const html = await (await fetch(`http://127.0.0.1:${port}/`)).text()
        return html.includes('id="__nuxt"') ? null : 'the page did not render'
      }
      last = `/api/health answered ${response.status} with version '${body.version}'`
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  return exited ? 'the process exited' : last
}

const problem = await check()
app.kill()
fs.rmSync(dataDir, { recursive: true, force: true })
if (problem) {
  console.error(`Node ${process.version}: the package did not start properly, ${problem}.`)
  console.error(output)
  process.exit(1)
}
console.log(`Node ${process.version}: started, /api/health reports ${expectedVersion}.`)
