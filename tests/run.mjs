import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

import { startServer } from './support/server.mjs';
import { createClient, startAppServer } from './support/app-server.mjs';
import { assertPinnedVersions, stubCdns } from './support/cdn.mjs';
import { createReporter } from './support/report.mjs';

const TESTS_DIR = dirname(fileURLToPath(import.meta.url));
const SITE_DIR = resolve(TESTS_DIR, '../public_www');

const BROWSER_SPECS = ['dashboard', 'insights', 'cashflow', 'filters', 'statement-parser', 'preferences'];

// Pure modules are checked in node: no browser, no server, milliseconds.
const UNIT_SPECS = ['parsers', 'breakdown'];

// Server routes are checked against the built Nitro server, each on its own instance so
// one spec's account and uploads cannot leak into the next.
const API_SPECS = ['auth', 'uploads'];

// Pages of the application, driven in a browser against that same server.
const APP_SPECS = ['account', 'differ'];

/**
 * Class-based visibility only behaves like production when the real utility CSS
 * is present, so it is generated from the pages themselves before the run.
 */
function buildTailwindCss() {
    const workDir = mkdtempSync(join(tmpdir(), 'tw-'));
    const config = join(workDir, 'tailwind.config.js');
    const input = join(workDir, 'in.css');
    const output = join(workDir, 'out.css');

    writeFileSync(config, `module.exports = {
        darkMode: 'class',
        content: ['${SITE_DIR}/**/*.{html,js}'],
        theme: { extend: { fontFamily: { sans: ['Inter', 'sans-serif'] } } }
    };`);
    writeFileSync(input, '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n');

    execFileSync('npx', ['tailwindcss', '-c', config, '-i', input, '-o', output, '--minify'], { stdio: 'pipe' });
    const css = readFileSync(output, 'utf8');
    rmSync(workDir, { recursive: true, force: true });
    return css;
}

/** Playwright's own error points at a download command; this says which one and why. */
async function launchBrowser() {
    try {
        return await chromium.launch();
    } catch (error) {
        if (!/Executable doesn't exist/.test(error.message)) throw error;
        const { version } = JSON.parse(readFileSync(new URL('../node_modules/playwright/package.json', import.meta.url), 'utf8'));
        throw new Error(
            `Chromium for playwright ${version} is not installed.\n` +
            'Run:  npx playwright install chromium\n' +
            'The playwright version is pinned exactly so the browser build stays reproducible.',
            { cause: error }
        );
    }
}

const pagesToCheck = [
    `${SITE_DIR}/insights/index.html`,
    `${SITE_DIR}/statement-parser/index.html`
];
await assertPinnedVersions(pagesToCheck);

let passed = 0;
let failed = 0;

for (const name of UNIT_SPECS) {
    const { default: spec } = await import(`./unit/${name}.mjs`);
    const reporter = createReporter(name);
    console.log(`\n${name}`);
    try {
        await spec({ fixtures: join(TESTS_DIR, 'fixtures'), check: reporter.check });
    } catch (error) {
        reporter.check(`spec crashed: ${error.message.split('\n')[0]}`, false);
    }
    passed += reporter.results.passed;
    failed += reporter.results.failed;
}

for (const name of API_SPECS) {
    const { default: spec } = await import(`./api/${name}.mjs`);
    const reporter = createReporter(name);
    console.log(`\napi/${name}`);

    const server = await startAppServer();
    try {
        await spec({
            server,
            client: createClient(server.base),
            fixtures: join(TESTS_DIR, 'fixtures'),
            check: reporter.check,
        });
    } catch (error) {
        reporter.check(`spec crashed: ${error.message.split('\n')[0]}`, false);
    } finally {
        await server.stop();
    }

    passed += reporter.results.passed;
    failed += reporter.results.failed;
}

const appBrowser = await launchBrowser();
for (const name of APP_SPECS) {
    const { default: spec } = await import(`./app/${name}.mjs`);
    const reporter = createReporter(name);
    console.log(`\napp/${name}`);

    const server = await startAppServer();
    const page = await appBrowser.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    try {
        await spec({ page, server, fixtures: join(TESTS_DIR, 'fixtures'), check: reporter.check });
        reporter.check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));
    } catch (error) {
        const shot = join(TESTS_DIR, `${name}-failure.png`);
        await page.screenshot({ path: shot }).catch(() => {});
        reporter.check(
            `spec crashed: ${error.message.split('\n')[0]} (at ${page.url()}, shot: ${shot})`,
            false,
        );
    } finally {
        await page.close();
        await server.stop();
    }

    passed += reporter.results.passed;
    failed += reporter.results.failed;
}
await appBrowser.close();

const tailwindCss = buildTailwindCss();
const server = await startServer(SITE_DIR);
const browser = await launchBrowser();

for (const name of BROWSER_SPECS) {
    const { default: spec } = await import(`./specs/${name}.mjs`);
    const reporter = createReporter(name);
    const page = await browser.newPage();
    const pageErrors = [];

    page.on('pageerror', e => pageErrors.push(`pageerror: ${e.message}`));
    page.on('console', m => {
        if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) {
            pageErrors.push(`console: ${m.text()}`);
        }
    });

    await stubCdns(page, { tailwindCss });
    console.log(`\n${name}`);

    try {
        const expectedErrors = await spec({ page, base: server.url, fixtures: join(TESTS_DIR, 'fixtures'), check: reporter.check }) ?? [];
        const unexpected = pageErrors.filter(e => !expectedErrors.some(allowed => e.includes(allowed)));
        reporter.check('no unexpected page errors', unexpected.length === 0, unexpected.join(' | '));
    } catch (error) {
        reporter.check(`spec crashed: ${error.message.split('\n')[0]}`, false);
    }

    await page.close();
    passed += reporter.results.passed;
    failed += reporter.results.failed;
}

await browser.close();
await server.close();

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
