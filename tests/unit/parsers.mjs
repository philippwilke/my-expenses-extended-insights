import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseTriodosStatement } from '../../public_www/statement-parser/js/parsers/triodos.js';
import { parseHanseaticBankStatement } from '../../public_www/statement-parser/js/parsers/hanseatic.js';
import { parsePayPayStatement } from '../../public_www/statement-parser/js/parsers/paypay.js';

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
}
