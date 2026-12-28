import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { createClient, startAppServer } from './support/app-server.mjs';
import { createReporter } from './support/report.mjs';

const TESTS_DIR = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(TESTS_DIR, 'fixtures');

// Pure modules are checked in node: no browser, no server, milliseconds.
const UNIT_SPECS = ['parsers', 'breakdown', 'timeline', 'comparison', 'i18n', 'backup'];

// Server routes are checked against the built Nitro server, each on its own instance so
// one spec's account and uploads cannot leak into the next.
const API_SPECS = ['auth', 'passkeys', 'uploads', 'limits', 'setup-guard', 'storage-limit'];

// Pages of the application, driven in a browser against that same server.
const APP_SPECS = ['journey', 'account', 'language', 'differ', 'statement', 'insights', 'scale', 'phone'];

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

let passed = 0;
let failed = 0;

const tally = (reporter) => {
    passed += reporter.results.passed;
    failed += reporter.results.failed;
};

for (const name of UNIT_SPECS) {
    const { default: spec } = await import(`./unit/${name}.mjs`);
    const reporter = createReporter(name);
    console.log(`\n${name}`);
    try {
        await spec({ fixtures: FIXTURES, check: reporter.check });
    } catch (error) {
        reporter.check(`spec crashed: ${error.message.split('\n')[0]}`, false);
    }
    tally(reporter);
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
            fixtures: FIXTURES,
            check: reporter.check,
        });
    } catch (error) {
        reporter.check(`spec crashed: ${error.message.split('\n')[0]}`, false);
    } finally {
        await server.stop();
    }

    tally(reporter);
}

const browser = await launchBrowser();
for (const name of APP_SPECS) {
    const { default: spec } = await import(`./app/${name}.mjs`);
    const reporter = createReporter(name);
    console.log(`\napp/${name}`);

    const server = await startAppServer();
    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    try {
        await spec({ page, server, fixtures: FIXTURES, check: reporter.check });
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

    tally(reporter);
}
await browser.close();

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
