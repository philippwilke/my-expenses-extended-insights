import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseTriodosStatement } from '../../shared/parsers/triodos.js';
import { parseHanseaticBankStatement } from '../../shared/parsers/hanseatic.js';
import { parsePayPayStatement } from '../../shared/parsers/paypay.js';
import { textFromItems } from '../../shared/parsers/pdf-text.js';
import { coveringRange, formatToInputDate } from '../../shared/parsers/format.js';

/**
 * The PDF parsers run on the plain text pdf.js extracts, so they can be checked
 * directly - no PDF, no browser. They had no coverage at all before.
 */
export default function ({ fixtures, check }) {
    const read = name => readFileSync(join(fixtures, name), 'utf8');

    // --- Triodos ----------------------------------------------------------
    const triodos = parseTriodosStatement(read('triodos-statement.txt'), 'Girokonto');
    const triodosTx = triodos.items.filter(i => i.type === 'transaction');
    const triodosBalances = triodos.items.filter(i => i.type === 'balance');

    check('Triodos: bank and IBAN are read',
        triodos.bankName === 'Triodos Bank (Girokonto)' && triodos.iban === 'DE12345678901234567890',
        `${triodos.bankName} / ${triodos.iban}`);
    check('Triodos: every booking is found',
        triodosTx.length === 3, `${triodosTx.length} transactions`);
    check('Triodos: S is a debit and H a credit',
        triodosTx[0].amount === -78.5 && triodosTx[1].amount === 2500,
        triodosTx.map(t => t.amount).join(', '));
    check('Triodos: the year comes from the opening balance line',
        triodosTx.every(t => t.bookingDate.endsWith('2024')), triodosTx[0].bookingDate);
    check('Triodos: opening and closing balance are kept',
        triodosBalances.length === 2 && triodosBalances[0].amount === 1250,
        triodosBalances.map(b => `${b.description}=${b.amount}`).join(' | '));
    check('Triodos: the period spans the bookings',
        triodos.dateRange.from === '05.02.2024' && triodos.dateRange.to === '20.02.2024',
        `${triodos.dateRange?.from} - ${triodos.dateRange?.to}`);

    // --- Hanseatic --------------------------------------------------------
    const hanseatic = parseHanseaticBankStatement(read('hanseatic-statement.txt'));
    const hanseaticTx = hanseatic.items.filter(i => i.type === 'transaction');

    check('Hanseatic: bank, IBAN and period are read',
        hanseatic.bankName === 'Hanseatic Bank' &&
        hanseatic.iban === 'DE12345678901234567890' &&
        hanseatic.dateRange.from === '01.03.2024',
        `${hanseatic.iban} / ${hanseatic.dateRange?.from}-${hanseatic.dateRange?.to}`);
    check('Hanseatic: bookings are found',
        hanseaticTx.length === 3, `${hanseaticTx.length}: ${hanseaticTx.map(t => t.description).join(' | ')}`);
    check('Hanseatic: a foreign-currency booking keeps its original amount and rate',
        hanseaticTx.some(t => /18\.500,00 JPY/.test(t.extraInfo) && /161,2345/.test(t.extraInfo)),
        hanseaticTx.map(t => t.extraInfo).filter(Boolean).join(' | '));
    check('Hanseatic: the interim-balance label is a key, not a translated string',
        hanseatic.items.every(i => !i.descriptionKey || i.descriptionKey === 'interimBalance'));

    // --- PayPay -----------------------------------------------------------
    const paypay = parsePayPayStatement(read('paypay-statement.csv'));
    const paypayTx = paypay.items.filter(i => i.type === 'transaction');

    check('PayPay: statement is read and amounts are signed',
        paypay.bankName === 'PayPay' &&
        paypayTx.some(t => t.amount < 0) && paypayTx.some(t => t.amount > 0),
        `${paypayTx.length} rows`);
    check('PayPay: thousands separators are stripped',
        paypayTx.every(t => Number.isFinite(t.amount)),
        paypayTx.map(t => t.amount).join(', '));
    check('PayPay: rows are in JPY and sorted newest first',
        paypayTx.every(t => t.currency === 'JPY') &&
        paypayTx[0].bookingDate === '17.02.2024',
        paypayTx.map(t => t.bookingDate).join(' > '));

    // --- Shape all three must share --------------------------------------
    for (const [name, result] of [['Triodos', triodos], ['Hanseatic', hanseatic], ['PayPay', paypay]]) {
        check(`${name}: every item carries the fields the view renders`,
            result.items.every(i =>
                typeof i.type === 'string' &&
                typeof i.amount === 'number' && Number.isFinite(i.amount) &&
                typeof i.currency === 'string'),
            `${result.items.length} items`);
    }

    // --- Reading a PDF's text ------------------------------------------------
    //
    // A PDF reader breaks a text run at every space and marks only the end of a visual line.
    // These checks pin down the reconstruction, because the parsers below read line structure.

    const items = (...pairs) => pairs.map(([str, hasEOL]) => ({ str, hasEOL: Boolean(hasEOL) }));

    check('words on one line stay on one line',
        textFromItems(items(['Triodos'], [' '], ['Bank', true])) === 'Triodos Bank\n');

    check('a line break appears only where the reader says the line ended',
        textFromItems(items(['IBAN:'], [' '], ['DE12', true], ['alter'], [' '], ['Kontostand', true]))
        === 'IBAN: DE12\nalter Kontostand\n');

    check('no items yield no text', textFromItems([]) === '');

    check('a statement read this way parses, where joining every item with a newline gives nothing',
        (() => {
            const lines = readFileSync(join(fixtures, 'triodos-statement.txt'), 'utf8').split('\n');
            const asRead = lines.flatMap((line, index) => {
                const words = line.split(' ');
                return words.flatMap((word, position) => position === words.length - 1
                    ? [{ str: word, hasEOL: index < lines.length - 1 }]
                    : [{ str: word, hasEOL: false }, { str: ' ', hasEOL: false }]);
            });
            const viaEol = parseTriodosStatement(textFromItems(asRead), 'Girokonto');
            const viaNewlines = parseTriodosStatement(asRead.map(i => i.str).join('\n'), 'Girokonto');
            return viaEol.items.filter(i => i.type === 'transaction').length === 3
                && viaNewlines.items.filter(i => i.type === 'transaction').length === 0;
        })());

    // --- The span the filter starts at -----------------------------------

    check('a booking can carry a value date before the declared period starts',
        triodos.dateRange.from === '05.02.2024' &&
        triodos.items.some(i => i.transactionDate === '03.02.2024'));

    const span = coveringRange(triodos.items, triodos.dateRange);
    check('so the span the filter starts at covers the bookings, not the declaration',
        formatToInputDate(span.from) === '2024-02-03' && formatToInputDate(span.to) === '2024-02-20',
        `${formatToInputDate(span.from)} - ${formatToInputDate(span.to)}`);

    check('a declared period wider than the bookings is kept, so nothing shrinks',
        (() => {
            const wide = coveringRange(triodos.items, { from: '01.01.2024', to: '31.12.2024' });
            return formatToInputDate(wide.from) === '2024-01-01'
                && formatToInputDate(wide.to) === '2024-12-31';
        })());

    check('entries without a date fall back to the declared period',
        (() => {
            const only = coveringRange([{ type: 'balance' }], { from: '01.02.2024', to: '29.02.2024' });
            return formatToInputDate(only.from) === '2024-02-01';
        })());

    check('with neither there is no span, and the filter stays empty',
        coveringRange([], null) === null);
}
