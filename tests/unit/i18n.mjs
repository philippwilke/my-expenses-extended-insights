import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ACCOUNT_TRANSLATIONS } from '../../shared/i18n/account.js';
import { CHROME_TRANSLATIONS } from '../../shared/i18n/chrome.js';
import { DIFFER_TRANSLATIONS } from '../../shared/i18n/differ.js';
import { FILES_TRANSLATIONS } from '../../shared/i18n/files.js';
import { INSIGHTS_TRANSLATIONS } from '../../shared/i18n/insights.js';
import { STATEMENT_TRANSLATIONS } from '../../shared/i18n/statement-parser.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const LANGUAGES = ['de', 'en', 'ja'];

const PACKS = {
    account: ACCOUNT_TRANSLATIONS,
    chrome: CHROME_TRANSLATIONS,
    differ: DIFFER_TRANSLATIONS,
    files: FILES_TRANSLATIONS,
    insights: INSIGHTS_TRANSLATIONS,
    statement: STATEMENT_TRANSLATIONS,
};

/** Every string a component asks the translator for, by the call that asks for it. */
function keysUsedIn(directories) {
    const keys = new Set();

    const walk = (directory) => {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
            const path = join(directory, entry.name);
            if (entry.isDirectory()) {
                walk(path);
                continue;
            }
            if (!/\.(vue|ts)$/.test(entry.name)) continue;

            const source = readFileSync(path, 'utf8');
            for (const [, key] of source.matchAll(/\b(?:t|format)\(\s*'([A-Za-z][\w]*)'/g)) keys.add(key);
            // Keys the components hold in their own tables and pass on as variables.
            for (const [, key] of source.matchAll(/'((?:view|currency|timeframe)[A-Z0-9][\w]*)'/g)) keys.add(key);
        }
    };

    for (const directory of directories) walk(join(ROOT, directory));
    return [...keys];
}

export default async function spec({ check }) {
    for (const [name, pack] of Object.entries(PACKS)) {
        const reference = Object.keys(pack.de);
        for (const language of LANGUAGES.slice(1)) {
            const missing = reference.filter((key) => !(key in pack[language]));
            check(`${name}: nothing is left untranslated in ${language}`,
                missing.length === 0, missing.join(', '));
        }
        const extra = LANGUAGES.slice(1).flatMap((language) =>
            Object.keys(pack[language]).filter((key) => !(key in pack.de)));
        check(`${name}: no translation outlives the key it belonged to`,
            extra.length === 0, extra.join(', '));
    }

    // A key the code asks for but no pack carries is shown to the user as the key itself.
    const known = new Set(Object.values(PACKS).flatMap((pack) => Object.keys(pack.de)));
    const unknown = keysUsedIn(['app/components', 'app/pages', 'app/layouts'])
        .filter((key) => !known.has(key));
    check('every string the pages ask for exists', unknown.length === 0, unknown.join(', '));

    // Four pages used to carry their German in the markup, which left the language switch
    // without effect on them. A page that asks the translator for nothing is that case again.
    const untranslated = readdirSync(join(ROOT, 'app/pages'))
        .filter((name) => name.endsWith('.vue'))
        .filter((name) => !/\b(?:t|format)\(\s*'/.test(
            readFileSync(join(ROOT, 'app/pages', name), 'utf8')));
    check('no page carries its text in the markup', untranslated.length === 0,
        untranslated.join(', '));
}
