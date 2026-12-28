# Deployment on netcup

The app runs as a Node app on netcup webhosting (Plesk, Node.js under Passenger).
**Publishing a GitHub release delivers it**, built and delivered by the components
`release/package` and `deploy/netcup-stages` of `philippwilke/utils`, whose READMEs explain
every step. This project only configures them:

| File                                 | What it says                                                                            |
| ------------------------------------ | --------------------------------------------------------------------------------------- |
| `.github/workflows/package.yml`      | How a release is built, started and attached                                            |
| `.github/workflows/deploy.yml`       | When a release is delivered; thin, takes the delivery from a branch                     |
| `.github/actions/deliver/action.yml` | Where each stage lives: marker, address, SSH settings                                   |
| `deploy/dev.env`, `production.env`   | The application's settings per stage, written to the server as `.env.json`              |
| `deploy/app.js`, `deploy/*.htaccess` | Startup file; `.htaccess` for the package root (safety net) and `public/_nuxt/` (cache) |
| `deploy/node-majors.json`            | The Node versions every package is started under before it is attached                  |
| `scripts/package-release.mjs`        | Assembles the package from the Node server build (`.output`)                            |
| `scripts/smoke-release.mjs`          | Starts the package like Passenger does and checks `/api/health` and the page            |

## How a release travels

1. **Publish a GitHub release** with a tag `vMAJOR.MINOR.PATCH`. Tick **"Set as a
   pre-release"** for the dev stage; a full release goes to production.
2. **Package** waits for CI to have passed on that commit, builds the Node server with the
   version (`APP_VERSION`), assembles `release/app`, starts it under Node 22 and 24 and
   attaches it to the release as `my-expenses-insights-<version>-linux-x64.tar.gz`.
3. **Deploy** sends that package over SSH, adds the stage's `.env.json`, switches the
   application directory over and restarts the app. It keeps the release only once
   `<URL>/api/health` reports its version; otherwise the server switches back to the previous
   release and the run fails.

## The package

```
app/                     ← application root (Passenger), replaced by every delivery
├── app.js               ← startup file: reads .env.json, starts server/index.mjs
├── package.json         ← { "type": "module" } for the startup file
├── .htaccess            ← refuses .env.json and server/ should app/ ever be web-served
├── .env.json            ← the stage's settings, written by the delivery, mode 600
├── .node-version        ← the Node major the panel is set to, from .nvmrc
├── nitro.json
├── public/              ← document root: built assets; _nuxt/.htaccess caches hashed files
└── server/              ← the Nitro server, its node_modules included
data/                    ← NUXT_DATA_DIR=../data
├── auth.json            ← the account: password hash, TOTP secret, passkeys, recovery codes
├── rate-limits.json     ← failed sign-in counters, so a restart does not clear a block
├── webauthn-challenges.json ← the open passkey exchanges, so another process can finish one
├── rates/               ← cached exchange rates, fetchable again
└── uploads/             ← the stored exports and their metadata
```

Nothing is installed on the server (its shell has no Node): the build carries its own
dependencies. The data directory lies next to the application directory, so no delivery
touches it, and switching back restores code, not data.

## Settings per stage

Both stages need these, as repository secrets and variables:

| Name                             | Kind     | What it is                                             |
| -------------------------------- | -------- | ------------------------------------------------------ |
| `DEV_URL` / `PRODUCTION_URL`     | variable | The stage's public origin, e.g. `https://example.org`  |
| `…_NUXT_SESSION_PASSWORD`        | secret   | At least 32 random characters; seals the session cookie |
| `…_NUXT_SETUP_TOKEN`             | secret   | Opens the one-time account setup; drop it afterwards    |
| `…_NUXT_EXCHANGE_RATE_KEY`       | secret   | Opens the exchange rate service; without it nothing converts |
| `…_DEPLOYMENT_SSH_HOST` and co.  | mixed    | Where to deliver, see `.github/actions/deliver`         |

**Without `NUXT_EXCHANGE_RATE_KEY` a stage cannot convert.** `/api/rates/status` reports
`unconfigured` and `/api/rates/<year>/<month>` answers 503, so the insights views drop every
foreign currency from their grouped figures and say so; the separated figures per currency
still work.

**Stored exports have a ceiling.** The data directory holds at most 200 MB of exports; a
further upload is refused with 507 until one is deleted. The 10 MB limit on a single file
bounds one request only, and `auth.json` shares the disk, so a full one would lock the
account out rather than merely refuse the next export. Set `NUXT_MAX_STORED_BYTES` to match
the hosting package if 200 MB does not suit it.

**Passkeys are bound to the origin.** `NUXT_WEBAUTHN_ORIGIN` follows `DEV_URL` /
`PRODUCTION_URL`; changing a stage's address invalidates the passkeys registered there, and
the password with its TOTP code remains the way back in. The server never reads the origin
from `Host` or `X-Forwarded-Host`, so a stage without the setting falls back to loopback and
passkeys simply stop working there - the setting is not optional on a public address.

## Setting the account up, once

1. Deliver a release with `NUXT_SETUP_TOKEN` set for that stage.
2. Open the app, enter the token and a password of at least 12 characters.
3. Scan the code that appears with an authenticator and confirm it. The account only becomes
   usable at that point.
4. Register a passkey from inside the app, then drop `NUXT_SETUP_TOKEN` with a later release.

## Backing the data up

A delivery never touches the data directory, which also means a delivery never copies it. The
account and the stored exports exist in exactly one place, and nothing in the repository can
reconstruct them.

```bash
node scripts/backup-data.mjs ../data /somewhere/outside   # on the server, over SSH
node scripts/restore-data.mjs <archive> ../data           # with the application stopped
```

The archive leaves out `rates/`, which can be fetched again, `rate-limits.json`, which
describes the last quarter of an hour, and `webauthn-challenges.json`, which describes the
last five minutes. Restoring unpacks over what is there, so an export
uploaded since survives; to get exactly the archive and nothing else, remove the directory
first. `npm run backup` and `npm run restore` are the same two scripts against `.data`, for a
local copy.

Keep a copy off the server. A backup that lives beside the thing it is backing up survives a
mistaken delivery, not a lost machine - and losing `auth.json` means losing the account itself,
password, second factor and recovery codes together.
