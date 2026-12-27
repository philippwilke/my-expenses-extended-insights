import { readFileSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

/**
 * Turns the raw V8 coverage that node writes under NODE_V8_COVERAGE into line, branch and
 * function numbers.
 *
 * This is deliberately not c8: c8 would be the usual answer, but it drags in test-exclude,
 * which depends on major versions of glob and minimatch that carry open advisories, so adding
 * it would trade a measurement for four of the very findings the rest of this work closes.
 * V8's data is precise about ranges and node writes it without any dependency; only the step
 * from ranges to lines needs a convention, and the one used here is stated in README.md.
 */

const ROOT = new URL('../../', import.meta.url);

/** What the in-process layer can see at all: the pure modules the unit specs import. */
export const MEASURED_DIRECTORIES = ['shared/analysis', 'shared/parsers'];

/**
 * A line counts if it holds code: V8 knows an offset, the line is not blank, and it is not a
 * comment. Comment detection is by first character, which is enough for this code base's
 * style - block comments continue with `*` and nothing opens a comment mid-line that is not
 * code as well.
 */
const isCommentLine = (line) => /^(\/\/|\/\*|\*)/.test(line.trim());

/** Innermost range wins, so wider ranges are laid down first and narrower ones overwrite. */
function countsByOffset(length, ranges) {
  const counts = new Int32Array(length).fill(-1);
  const widestFirst = [...ranges].sort(
    (a, b) => b.endOffset - b.startOffset - (a.endOffset - a.startOffset),
  );
  for (const range of widestFirst) {
    const end = Math.min(range.endOffset, length);
    for (let offset = Math.max(range.startOffset, 0); offset < end; offset++) {
      counts[offset] = range.count;
    }
  }
  return counts;
}

function measureScript(source, functions) {
  const counts = countsByOffset(source.length, functions.flatMap((entry) => entry.ranges));

  let lines = 0;
  let coveredLines = 0;
  let offset = 0;
  for (const line of source.split('\n')) {
    const start = offset;
    offset += line.length + 1;
    if (!line.trim() || isCommentLine(line)) continue;

    let known = false;
    let covered = false;
    for (let index = start; index < start + line.length; index++) {
      if (/\s/.test(source[index])) continue;
      if (counts[index] < 0) continue;
      known = true;
      if (counts[index] > 0) covered = true;
    }
    if (!known) continue;
    lines++;
    if (covered) coveredLines++;
  }

  // The first range of an entry is the function itself; the rest are the blocks V8 tracked
  // inside it, which is as close to "branches" as its data gets.
  const blocks = functions.flatMap((entry) => (entry.isBlockCoverage ? entry.ranges.slice(1) : []));
  const callables = functions.map((entry) => entry.ranges[0]).filter(Boolean);

  return {
    lines,
    coveredLines,
    branches: blocks.length,
    coveredBranches: blocks.filter((range) => range.count > 0).length,
    functions: callables.length,
    coveredFunctions: callables.filter((range) => range.count > 0).length,
  };
}

/** Every module in the measured set, so one that no spec loaded shows up instead of vanishing. */
async function measuredFiles() {
  const found = [];
  for (const directory of MEASURED_DIRECTORIES) {
    const names = await readdir(new URL(directory, ROOT));
    found.push(...names.filter((name) => name.endsWith('.js')).map((name) => `${directory}/${name}`));
  }
  return found.sort();
}

const isMeasured = (path) => MEASURED_DIRECTORIES.some((directory) => path.startsWith(`${directory}/`));

/**
 * Reads every coverage file a run left behind and folds them into one report. Several
 * processes may have written, and the same module may appear more than once, so the counts
 * of a file are taken from the dump that saw the most of it rather than added up.
 */
export async function collectCoverage(directory) {
  const perFile = new Map();

  for (const name of await readdir(directory)) {
    if (!name.endsWith('.json')) continue;
    const dump = JSON.parse(await readFile(join(directory, name), 'utf8'));

    for (const script of dump.result ?? []) {
      if (!script.url.startsWith('file:')) continue;
      const path = relative(fileURLToPath(ROOT), fileURLToPath(script.url)).replaceAll('\\', '/');
      if (!isMeasured(path)) continue;

      const measured = measureScript(readFileSync(fileURLToPath(script.url), 'utf8'), script.functions);
      const best = perFile.get(path);
      if (!best || measured.coveredLines > best.coveredLines) perFile.set(path, measured);
    }
  }

  const files = (await measuredFiles()).map((path) => ({ path, ...(perFile.get(path) ?? null), loaded: perFile.has(path) }));
  const total = files.reduce(
    (sum, file) => ({
      lines: sum.lines + (file.lines ?? 0),
      coveredLines: sum.coveredLines + (file.coveredLines ?? 0),
      branches: sum.branches + (file.branches ?? 0),
      coveredBranches: sum.coveredBranches + (file.coveredBranches ?? 0),
      functions: sum.functions + (file.functions ?? 0),
      coveredFunctions: sum.coveredFunctions + (file.coveredFunctions ?? 0),
    }),
    { lines: 0, coveredLines: 0, branches: 0, coveredBranches: 0, functions: 0, coveredFunctions: 0 },
  );

  return { files, total };
}

export const share = (covered, total) => (total === 0 ? 100 : (covered / total) * 100);

const percent = (covered, total) => `${share(covered, total).toFixed(1).padStart(5)}%`;

/** A fixed-width table, so a CI log shows the numbers without a viewer. */
export function formatCoverage({ files, total }) {
  const width = Math.max(...files.map((file) => file.path.length), 'all measured modules'.length);
  const row = (name, file) =>
    `  ${name.padEnd(width)}  ${percent(file.coveredLines, file.lines)}  ` +
    `${percent(file.coveredBranches, file.branches)}  ${percent(file.coveredFunctions, file.functions)}` +
    `  ${String(file.lines - file.coveredLines).padStart(5)}`;

  const lines = [
    `  ${'module'.padEnd(width)}  ${' lines'}  ${'branch'}  ${' funcs'}  ${'  gap'}`,
    `  ${'-'.repeat(width)}  ------  ------  ------  -----`,
    ...files.map((file) =>
      file.loaded
        ? row(file.path, file)
        : `  ${file.path.padEnd(width)}  ${'not loaded by the measured layer'}`,
    ),
    `  ${'-'.repeat(width)}  ------  ------  ------  -----`,
    row('all measured modules', total),
  ];
  return lines.join('\n');
}
