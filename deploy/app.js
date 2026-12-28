/*
 * The startup file of the release package (docs/deployment.md). netcup runs Node apps under
 * Passenger, which looks for `app.js` in the application root and loads it with `require()`.
 *
 * - No `await` at any depth: Node can `require()` an ES module, but not one that awaits at the
 *   top level (ERR_REQUIRE_ASYNC_MODULE). The server is therefore loaded with `import()`.
 * - The working directory is set to this file's directory, so relative paths such as
 *   `NUXT_DATA_DIR=../data` mean the same whatever directory the app server starts in.
 * - The stage's settings arrive as `.env.json` next to this file, written by the delivery; they
 *   go into the environment before the server reads its configuration. A variable the
 *   environment already has (e.g. from the hosting panel) wins.
 */
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('.', import.meta.url)))

const settings = new URL('./.env.json', import.meta.url)
if (fs.existsSync(settings)) {
  for (const [name, value] of Object.entries(JSON.parse(fs.readFileSync(settings, 'utf8')))) {
    process.env[name] ??= value
  }
}

import('./server/index.mjs').catch((error) => {
  console.error(`The app could not start on Node ${process.version}:`, error)
  process.exit(1)
})
