/*
 * Assembles release/app from the Node server build in .output: what the netcup delivery puts on
 * the server (docs/deployment.md). The Package workflow builds first, with APP_VERSION set, so
 * that /api/health reports the release's version:
 *
 *   APP_VERSION=1.2.0 npm run build && node scripts/package-release.mjs
 *
 * The build is self-contained: Nitro copies the server's dependencies into
 * .output/server/node_modules, so nothing is installed on the server, whose shell has no Node.
 *
 * The package holds plain files and directories only: the server's receiver refuses links, since
 * one could send a later entry of the archive anywhere. Nitro links the places that use another
 * version of a package to node_modules/.nitro/<name>@<version>, so links are copied as what
 * they point to.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const output = path.join(root, '.output')
const release = path.join(root, 'release')
const app = path.join(release, 'app')

for (const part of ['server/index.mjs', 'public', 'nitro.json']) {
  if (!fs.existsSync(path.join(output, part))) {
    throw new Error(`.output/${part} is missing; run "npm run build" first.`)
  }
}

/** Copies a file or directory, writing every link as what it points to (fs.cpSync's `dereference` only resolves the top). */
function copyResolved(source, target) {
  const real = fs.realpathSync(source)
  if (fs.statSync(real).isDirectory()) {
    fs.mkdirSync(target, { recursive: true })
    for (const name of fs.readdirSync(real)) {
      copyResolved(path.join(real, name), path.join(target, name))
    }
  } else {
    fs.copyFileSync(real, target)
  }
}

fs.rmSync(release, { recursive: true, force: true })
fs.mkdirSync(app, { recursive: true })
for (const part of ['server', 'public', 'nitro.json']) {
  copyResolved(path.join(output, part), path.join(app, part))
}
fs.copyFileSync(path.join(root, 'deploy/app.js'), path.join(app, 'app.js'))
fs.copyFileSync(path.join(root, 'deploy/app.htaccess'), path.join(app, '.htaccess'))

const assets = path.join(app, 'public/_nuxt')
if (fs.existsSync(assets)) {
  fs.copyFileSync(path.join(root, 'deploy/nuxt-assets.htaccess'), path.join(assets, '.htaccess'))
}

/*
 * The hosting panel keeps the Node version it runs in .node-version in the application root
 * (Plesk writes one when Node.js is switched on). The package brings it, from .nvmrc, so the
 * file belongs to the delivery: one the panel left there would otherwise be something no
 * delivery brought, which stops the delivery. The panel is set to this same version.
 */
fs.copyFileSync(path.join(root, '.nvmrc'), path.join(app, '.node-version'))
// An ES module startup file needs the nearest package.json to say so.
fs.writeFileSync(path.join(app, 'package.json'), `${JSON.stringify({ type: 'module' }, null, 2)}\n`)

const special = fs
  .readdirSync(app, { recursive: true, withFileTypes: true })
  .filter((entry) => !entry.isFile() && !entry.isDirectory())
  .map((entry) => path.relative(app, path.join(entry.parentPath, entry.name)))
if (special.length) {
  throw new Error(
    `release/app may hold plain files and directories only, not ${special.join(', ')}.`,
  )
}

console.log(`release/app is ready (${fs.readdirSync(app).join(', ')}).`)
