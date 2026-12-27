# My Expenses - Extended Insights

Tools around the [My Expenses](https://github.com/mtotschnig/MyExpenses) Android
app, behind a login. It is a [Nuxt](https://nuxt.com) application: the browser
renders the analyses, the server keeps the account and the stored exports, and
it runs on netcup through the same release workflows as the other projects here.

## Project structure

```
app/                        What the browser renders
├── pages/                  sign-in, setup, index (files), insights,
│                           statement, reconcile
├── components/             KpiTiles, DashboardPanel, CashflowPanel,
│                           TimelinePanel, ComparisonPanel, TransactionsPanel,
│                           LineChart, UploadPicker
├── composables/            useAuth, useInsights, useInsightsText,
│                           usePreferences, useI18n
├── middleware/             auth.global - every page needs a session
├── utils/palette.js        The validated chart palette, read from the tokens
└── assets/styles/          tokens.css, components.css

server/                     What only the server may do
├── api/auth/               sign-in, setup, TOTP, sign-out
├── api/passkeys/           registration and login
├── api/uploads/            store, list, read, delete
├── api/rates/              exchange rates, with the key kept server-side
├── middleware/             require-session
└── utils/                  auth, session, webauthn, uploads, rate-limit

shared/                     Pure modules both sides import
├── analysis/               parsing, breakdown, currency, period, filter,
│                           timeline, comparison, rates, diff
├── parsers/                triodos, paypay, hanseatic, detect, pdf-text
├── i18n/                   the translation packs
└── uploads.ts              the shape of a stored export

deploy/                     What the release carries: app.js, .htaccess, env
scripts/                    package-release.mjs, smoke-release.mjs
tests/                      unit/ (node), api/ + app/ (built server), fixtures/
```

Colour lives in `tokens.css` only. Charts draw on canvas and cannot read CSS, so
they resolve the same custom properties through `getComputedStyle` rather than
keeping a second copy of the palette; a theme change invalidates that cache and
redraws.

Theme and language are kept under the `theme` and `language` keys in
`localStorage` and applied by a client plugin before the first paint. German,
English and Japanese are supported; the default follows the browser. Every page
reads its text from a pack under `shared/i18n/`, so a language change rewrites
all of them - `tests/unit/i18n.mjs` refuses a page that holds text of its own.

## Signing in

The first start has no account. `/setup` takes a setup token
(`NUXT_SETUP_TOKEN`) and a password, then shows the TOTP secret to scan once.
From then on `/sign-in` takes the password plus a six-digit code, or a passkey
registered under `/`. A used code cannot be used again, and attempts are rate
limited.

## Tools

### Files (`/`)

Exports are uploaded here and kept on the server, so an analysis does not need
the file at hand. A stored export is identified by the SHA-256 of its contents,
which makes uploading the same file twice a no-op, and it is labelled from what
is inside it - `my-expenses_2024-01-15_2025-03-30_19` - with the original
filename kept only for display. Each one can be deleted again.

### Insights (`/insights`)

Reads a stored My Expenses export across five views:

| View | Answers |
|---|---|
| Dashboard | How did this period go, and what changed most against the one before it |
| Mittelfluss | Where the money goes - the split at a glance, then category by category |
| Zeitverlauf | How it developed, over a chosen range, periodic or cumulative |
| Vergleich | How years compare, per category |
| Transaktionen | The rows themselves, sortable and searchable |

The filter bar carries only the controls that apply to the view you are on.
Year, month, currency and category filters reach every view that uses them.

The cashflow view descends through the category hierarchy the export carries:
top category, subcategory, and deeper if the file has it. Both forms of export
are read - one `Category` column holding `Wohnen > Miete`, or separate
`Category` and `Subcategory` columns.

Foreign amounts are converted through `/api/rates/*`. The key for that service
stays on the server (`NUXT_EXCHANGE_RATE_KEY`) instead of being shipped in the
browser bundle, and past months are cached beside the data so the same month is
fetched once. A banner reports how many *rates* could not be loaded, and each
affected row is marked, because an unconverted amount is shown as booked.

#### CSV import settings

Export from the app with these settings so the parser recognises the columns.

**Settings** (`My Expenses > Settings > Import / Export > Export to CSV`)
-   [x] Use separate columns for each level of category hierarchy
-   [x] Use separate columns for income and expenses
-   [x] Use separate columns for date and time
-   [ ] Original amount / Equivalent Amount

**Export** (`My Expenses > Export`)
-   **Data format**: CSV
-   **Delimiter**: `,` (comma)
-   **Date format**: `dd.MM.yy`
-   **Time format**: `HH:mm`
-   **Decimal separator**: `.` (dot)
-   **Character encoding**: UTF-8

The parser needs a date column plus either an amount column or an
income/expense pair; it reports what is missing if a file does not have them.

### Statement parser (`/statement`)

Reads a bank statement: PDF statements from Triodos Bank and Hanseatic Bank, and
PayPay CSV exports. The bank is recognised against a whitespace-collapsed copy
of the text, so it does not depend on how the PDF happens to be typeset, and the
date filter is prefilled from the bookings themselves rather than from the
declared period - a booking whose value date falls outside that period is still
shown.

### Reconciliation (`/reconcile`)

Compares a My Expenses export against one or more PayPay statements and reports
matches, amount mismatches, bookings only in the app and bookings missing from
it. Points spent are reconciled separately so the effective balance can be
compared with the app balance.

## Local development

```sh
npm install
npm run dev
```

The development server needs `NUXT_SESSION_PASSWORD` (32 characters or more) and
`NUXT_SETUP_TOKEN`; see `deploy/dev.env` for the full list. Data is written to `.data/` unless
`NUXT_DATA_DIR` says otherwise.

Passkeys work locally without `NUXT_WEBAUTHN_ORIGIN`: the server pins the origin itself rather
than trusting the request, and falls back to `http://localhost:3000`, or to `PORT` where that
is set. Serving on another port (`nuxt dev --port` does not reach the server) or another host
means setting `NUXT_WEBAUTHN_ORIGIN`.

## Dependencies

`dependencies` are what the delivered server and the browser bundle import at runtime -
`otpauth` among them, because `server/utils/auth.ts` verifies TOTP codes with it. Everything
that only builds, lints or tests the project belongs under `devDependencies`, so
`npm ci --omit=dev && npm run build` has to keep working.

`overrides` pin two transitive packages that `nuxt`/`nitropack` pull in and that carried
advisories: `tar` (node-tar, high) and the `minimatch` under `readdir-glob` (moderate). Both
are build-time only and neither ships in `.output/server/node_modules`, but `npm audit` is kept
at zero rather than annotated, since both fixes are patch bumps - the alternative, a major jump
on `nuxt` or `nitropack`, would be a change of stack. Drop an override once the package above it
depends on a fixed version by itself.

## Tests and linting

```sh
npm run check    # lint, typecheck and tests
npm test         # the suite on its own
```

`npm test` runs three layers against one Nuxt build:

- **unit** - the pure modules in node: the three statement parsers on the text
  pdf.js extracts, aggregation, currency conversion, filters, CSV parsing,
  timeline bucketing and the year comparison.
- **api** - the server routes against the real Nitro server, each spec on its own
  instance with its own data directory, so one spec's account and uploads cannot
  leak into the next.
- **app** - the pages in headless Chromium against that same server: the whole
  account flow, storing and deleting exports, the language switch on every page,
  every insights view and filter, both statement formats and the reconciliation
  run.

Around 300 checks in roughly a minute and a half.

`npm run lint` covers every source file. `npm run typecheck` type-checks the
application, including the shared JavaScript modules through their JSDoc.

## Continuous integration

`.github/workflows/ci.yml` runs `lint`, `types` and `tests` on every pull
request and on pushes to `main`.

To make them block merging, mark them as required once - the workflow file
cannot do this itself:

**Settings → Branches → Add branch ruleset** (or *Add rule*) for `main`

1.  Enable **Require status checks to pass before merging**.
2.  Add `lint`, `types` and `tests` to the required checks.
3.  Optionally enable **Require branches to be up to date before merging** so a
    branch is re-tested against the latest `main`.

## Backups

The data directory (`.data` locally, `../data` on the server) holds the account and every
stored export, and nothing else in the repository can reconstruct it.

```bash
npm run backup                    # writes backups/data-<timestamp>.tar.gz
npm run restore backups/data-...tar.gz
```

Restore with the application stopped. `docs/deployment.md` covers the server, what the archive
leaves out and why a copy belongs off the machine.

## Deployment

A GitHub release tag `vX.Y.Z` is packaged and delivered to netcup through the
central workflows. `docs/deployment.md` describes the whole path, the secrets it
needs and how to roll back.
