import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { collectCoverage, formatCoverage, share, MEASURED_DIRECTORIES } from './support/coverage.mjs';

/**
 * Runs the suite and reports how much of the pure modules it executed.
 *
 * Only the unit layer is measured, and only what runs in this process. The api and app specs
 * drive a built Nitro server in a child process, whose code is one rolled-up bundle; counting
 * that would report the bundle, not `server/`, so the child is started without coverage
 * instead of with a number that looks like more than it is. README.md says the same, and the
 * report below names every module of the measured set, loaded or not.
 */

const ROOT = new URL('../', import.meta.url);
const coverageDirectory = mkdtempSync(join(tmpdir(), 'mxi-coverage-'));

const suite = spawn(process.execPath, [fileURLToPath(new URL('tests/run.mjs', ROOT))], {
    cwd: fileURLToPath(ROOT),
    stdio: 'inherit',
    env: { ...process.env, NODE_V8_COVERAGE: coverageDirectory },
});

const code = await new Promise((resolve) => suite.once('exit', resolve));

try {
    const report = await collectCoverage(coverageDirectory);
    console.log(`\ncoverage of ${MEASURED_DIRECTORIES.join(', ')}, from the unit specs only`);
    console.log(formatCoverage(report));

    // Nothing loaded at all is a broken measurement, not a perfect one, so it is not dressed
    // up as a percentage.
    console.log(report.total.lines === 0
        ? '\nNo coverage data: the run loaded none of the measured modules.'
        : `\n${share(report.total.coveredLines, report.total.lines).toFixed(1)}% of lines and ` +
          `${share(report.total.coveredBranches, report.total.branches).toFixed(1)}% of branches. ` +
          'The api and app layers are not measured; README.md explains why.');

    // Kept as a file as well, so a later run or a CI step can read the numbers back.
    mkdirSync(new URL('coverage/', ROOT), { recursive: true });
    writeFileSync(
        new URL('coverage/summary.json', ROOT),
        `${JSON.stringify({ measuredDirectories: MEASURED_DIRECTORIES, measuredLayer: 'unit', ...report }, null, 2)}\n`,
    );
} finally {
    rmSync(coverageDirectory, { recursive: true, force: true });
}

process.exit(code ?? 1);
