import { BreakdownService } from '../../shared/analysis/BreakdownService.js';
import { CurrencyService } from '../../shared/analysis/CurrencyService.js';
import { FilterService } from '../../shared/analysis/FilterService.js';
import { PeriodService } from '../../shared/analysis/PeriodService.js';
import { TransactionParser } from '../../shared/analysis/TransactionParser.js';

const tx = (path, amount, type = 'expense', date = '2024-02-15T12:00:00.000Z') =>
    ({ categoryPath: path, category: path[0], displayAmount: amount, amount, type, date, currency: 'EUR' });

export default function ({ check }) {
    const data = [
        tx(['Wohnen', 'Miete'], 900), tx(['Wohnen', 'Miete'], 900),
        tx(['Wohnen', 'Strom'], 80),
        tx(['Wohnen', 'Nebenkosten', 'Wasser'], 30),
        tx(['Lebensmittel'], 400),
        tx(['Freizeit', 'Kino'], 24),
        tx(['Einkommen'], 2500, 'income')
    ];

    // --- Aggregation ------------------------------------------------------
    const totals = BreakdownService.totals(data);
    check('totals separate income from expenses',
        totals.income === 2500 && totals.expense === 2334 && totals.net === 166,
        JSON.stringify(totals));

    const top = BreakdownService.childrenOf(data, { type: 'expense' });
    check('the top level is ranked and shares sum to one',
        top[0].key === 'Wohnen' &&
        Math.abs(top.reduce((a, i) => a + i.share, 0) - 1) < 1e-9,
        top.map(i => `${i.key}=${i.total}`).join(' '));
    check('a level knows whether it can be opened',
        top.find(i => i.key === 'Wohnen').hasChildren === true &&
        top.find(i => i.key === 'Lebensmittel').hasChildren === false);

    const second = BreakdownService.childrenOf(data, { path: ['Wohnen'], type: 'expense' });
    check('one level down splits that category only',
        second.map(i => i.key).join(',') === 'Miete,Strom,Nebenkosten' && second[0].total === 1800,
        second.map(i => `${i.key}=${i.total}`).join(' '));

    const third = BreakdownService.childrenOf(data, { path: ['Wohnen', 'Nebenkosten'], type: 'expense' });
    check('a third level is reachable', third.length === 1 && third[0].key === 'Wasser');

    const folded = BreakdownService.fold(top, 2, 'Andere');
    check('folding keeps the sum and counts what it folded',
        folded.length === 2 &&
        BreakdownService.isOther(folded[1]) &&
        folded[1].folded === 2 &&
        Math.abs(folded.reduce((a, i) => a + i.total, 0) - totals.expense) < 1e-9,
        folded.map(i => i.total).join('+'));
    check('folding below the limit changes nothing',
        BreakdownService.fold(top, 10, 'Andere') === top);

    // --- Currency ---------------------------------------------------------
    const mixed = [
        { amount: 100, currency: 'EUR', type: 'expense', category: 'A', date: '2024-02-12T12:00:00.000Z' },
        { amount: 1200, currency: 'JPY', type: 'expense', category: 'B', date: '2024-02-12T12:00:00.000Z' },
        { amount: 900, currency: 'JPY', type: 'expense', category: 'B', date: '2024-02-13T12:00:00.000Z' }
    ];
    const rate = (date, currency) => (currency === 'JPY' ? 160 : 1);

    const converted = CurrencyService.process(mixed, 'EUR_CONVERTED', rate);
    check('converted mode converts every row and reports no gap',
        converted.transactions.length === 3 &&
        Math.abs(converted.transactions[1].displayAmount - 7.5) < 1e-9 &&
        converted.missingRates === 0,
        converted.transactions.map(t => t.displayAmount.toFixed(2)).join(', '));

    const only = CurrencyService.process(mixed, 'JPY_ONLY', rate);
    check('"only" mode keeps natively booked rows and does not convert them',
        only.transactions.length === 2 && only.transactions[0].displayAmount === 1200);

    // EUR is the API's base currency, so it always resolves; only JPY is missing.
    const baseOnly = (date, currency) => (currency === 'EUR' ? 1 : null);
    const noRates = CurrencyService.process(mixed, 'EUR_CONVERTED', baseOnly);
    check('missing rates are counted per day and currency, not per row',
        noRates.missingRates === 2 && noRates.transactions.filter(t => t.rateMissing).length === 2,
        `${noRates.missingRates} rates for 2 rows on 2 days`);
    check('a row that needs no conversion is never counted as missing',
        noRates.transactions.find(t => t.currency === 'EUR').rateMissing === false);

    // --- Filters ----------------------------------------------------------
    const dated = [
        tx(['A'], 1, 'expense', '2024-01-15T12:00:00.000Z'),
        tx(['A'], 1, 'expense', '2024-02-15T12:00:00.000Z'),
        tx(['B'], 1, 'expense', '2025-02-15T12:00:00.000Z')
    ];
    check('the period filter narrows by year and by month',
        FilterService.byPeriod(dated, { year: '2024', month: 'all' }).length === 2 &&
        FilterService.byPeriod(dated, { year: '2024', month: '02' }).length === 1 &&
        FilterService.byPeriod(dated, { year: 'all', month: 'all' }).length === 3);
    check('the category filter keeps only selected categories',
        FilterService.byCategory(dated, { categories: new Set(['A']) }).length === 2);

    // --- Previous period --------------------------------------------------
    check('no period selected means nothing to compare against',
        PeriodService.previous(dated, { year: 'all', month: 'all' }).length === 0 &&
        PeriodService.hasComparablePeriod({ year: 'all' }) === false);
    check('a year compares against the year before',
        PeriodService.previous(dated, { year: '2025', month: 'all' }).length === 2);
    check('a month compares against the month before, across a year boundary',
        PeriodService.previous(dated, { year: '2024', month: '02' }).length === 1 &&
        PeriodService.previous(dated, { year: '2025', month: '01' })
            .every(t => new Date(t.date).getFullYear() === 2024));

    // --- Parsing ----------------------------------------------------------
    const separate = TransactionParser.parse(
        'Date,Income,Expense,Currency,Category,Subcategory\n20.01.24,,900,EUR,Wohnen,Miete\n');
    check('separate level columns become a path',
        separate.transactions[0].categoryPath.join('>') === 'Wohnen>Miete');

    const inline = TransactionParser.parse('Date,Income,Expense,Category\n20.01.24,,80,Wohnen > Nebenkosten > Strom\n');
    check('a single column with separators becomes the same path',
        inline.transactions[0].categoryPath.join('>') === 'Wohnen>Nebenkosten>Strom' &&
        inline.transactions[0].subcategory === 'Nebenkosten');

    check('a file without the required columns is rejected by name',
        TransactionParser.parse('foo,bar\n1,2\n').error === 'csvMissingColumns');
    check('an empty file is rejected by name',
        TransactionParser.parse('Date,Income,Expense\n').error === 'emptyCsvError');
    check('rows without a usable date or amount are dropped, not turned into NaN',
        TransactionParser.parse('Date,Income,Expense\nnotadate,,5\n20.01.24,,\n20.01.24,,7\n')
            .transactions.length === 1);

    const semicolon = TransactionParser.parse('Date;Income;Expense;Category\n20.01.24;;1.234,56;Wohnen\n');
    check('a semicolon file with German decimals is read',
        Math.abs(semicolon.transactions[0].amount - 1234.56) < 1e-9,
        String(semicolon.transactions[0]?.amount));

    // A My Expenses export carries both a payee and a description, and "Payee/Payer" comes
    // first: the description used to lose to it purely on column order.
    const withBoth = TransactionParser.parse([
        'Date,Payee/Payer,Amount,Currency,Category,Description',
        '15.01.24,Supermarkt,-12.50,EUR,Lebensmittel,Wocheneinkauf',
    ].join('\n'));
    check('a description column wins over a payee column that precedes it',
        withBoth.transactions[0]?.description === 'Wocheneinkauf',
        withBoth.transactions[0]?.description);

    const payeeOnly = TransactionParser.parse([
        'Date,Payee/Payer,Amount,Currency,Category',
        '15.01.24,Supermarkt,-12.50,EUR,Lebensmittel',
    ].join('\n'));
    check('and the payee stands in when there is no description column',
        payeeOnly.transactions[0]?.description === 'Supermarkt',
        payeeOnly.transactions[0]?.description);

}
