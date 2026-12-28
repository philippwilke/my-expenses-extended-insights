import { BreakdownService } from '../../shared/analysis/BreakdownService.js';
import { ALL_CURRENCIES, APPROXIMATION_LIMIT_DAYS, CurrencyService, DEFAULT_CURRENCY } from '../../shared/analysis/CurrencyService.js';
import { FilterService } from '../../shared/analysis/FilterService.js';
import { PeriodService } from '../../shared/analysis/PeriodService.js';
import { TransactionParser } from '../../shared/analysis/TransactionParser.js';
import { monthsNeeded, nearestRate, rateIndex } from '../../shared/analysis/rates.js';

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

    /** A rate table stands in as a lookup, so each of the three states can be posed on its own. */
    const yen = (distanceDays, rateDate = '2024-02-12T00:00:00.000Z') => (date, currency) =>
        (currency === 'JPY' ? { rate: 160, rateDate, distanceDays } : { rate: 1, rateDate: null, distanceDays: 0 });

    // State one: a rate is there and it is close enough.
    const grouped = CurrencyService.process(mixed, ALL_CURRENCIES, yen(3));
    check('a rate within the limit converts and says nothing',
        grouped.transactions.length === 3
        // 1200 JPY at 160 JPY per EUR is 7.50 EUR, 900 JPY is 5.625 EUR.
        && Math.abs(grouped.transactions[1].displayAmount - 7.5) < 1e-9
        && Math.abs(grouped.transactions[2].displayAmount - 5.625) < 1e-9
        && grouped.transactions.every(t => t.rateApproximate === false)
        && grouped.approximated.length === 0
        && grouped.excluded.length === 0,
        grouped.transactions.map(t => t.displayAmount.toFixed(3)).join(', '));

    // State two: the only rate on offer lies further away than the limit allows.
    const far = APPROXIMATION_LIMIT_DAYS + 15;
    const approximate = CurrencyService.process(mixed, ALL_CURRENCIES, yen(far));
    check('a rate beyond the limit still converts, but counts as approximated',
        approximate.transactions.length === 3
        && Math.abs(approximate.transactions[1].displayAmount - 7.5) < 1e-9
        && approximate.transactions.filter(t => t.rateApproximate).length === 2
        && approximate.transactions.find(t => t.currency === 'EUR').rateApproximate === false
        && approximate.excluded.length === 0,
        `${approximate.transactions.filter(t => t.rateApproximate).length} of 3 approximated`);
    check('exactly at the limit nothing is approximated yet, one day past it everything is',
        CurrencyService.process(mixed, ALL_CURRENCIES, yen(APPROXIMATION_LIMIT_DAYS))
            .approximated.length === 0
        && CurrencyService.process(mixed, ALL_CURRENCIES, yen(APPROXIMATION_LIMIT_DAYS + 1))
            .approximated.length === 2);

    // Point four of the brief: which booking, which rate, how far away, all inspectable.
    check('every approximated booking is listed with its rate and its distance',
        approximate.approximated.length === 2
        && approximate.approximated.every(row =>
            row.currency === 'JPY'
            && row.rateDistanceDays === far
            && row.rateDate === '2024-02-12T00:00:00.000Z'
            && typeof row.amount === 'number'),
        approximate.approximated.map(row => `${row.amount} ${row.currency} @${row.rateDistanceDays}d`).join(', '));

    // State three: the currency has no rate at all and cannot be grouped.
    const baseOnly = (date, currency) => (currency === 'EUR' ? { rate: 1, rateDate: null, distanceDays: 0 } : null);
    const withoutRates = CurrencyService.process(mixed, ALL_CURRENCIES, baseOnly);
    check('a currency without any rate is left out of the grouped figures entirely',
        withoutRates.transactions.length === 1
        && withoutRates.transactions[0].currency === 'EUR'
        // The total must be the 100 EUR alone, never 100 + 2100 raw yen.
        && BreakdownService.totals(withoutRates.transactions).expense === 100,
        `${withoutRates.transactions.length} rows, ${BreakdownService.totals(withoutRates.transactions).expense} total`);
    check('and is named with how much it would have contributed, in its own currency',
        withoutRates.excluded.length === 1
        && withoutRates.excluded[0].currency === 'JPY'
        && withoutRates.excluded[0].count === 2
        && withoutRates.excluded[0].amount === 2100
        && withoutRates.approximated.length === 0,
        JSON.stringify(withoutRates.excluded));

    // Picking one concrete currency: its own rows, its own sum, no rate involved at all - the
    // lookup here would refuse JPY, which must not matter.
    const only = CurrencyService.process(mixed, 'JPY', baseOnly);
    check('one concrete currency keeps its own rows, converts nothing and excludes nothing',
        only.transactions.length === 2
        && only.transactions.every(t => t.currency === 'JPY')
        && only.transactions[0].displayAmount === 1200
        && only.transactions[1].displayAmount === 900
        // 1,200 + 900 yen, summed as yen - never divided by a rate, never mixed with the 100 EUR.
        && BreakdownService.totals(only.transactions).expense === 2100
        && only.excluded.length === 0
        && only.approximated.length === 0,
        `${only.transactions.length} rows, ${BreakdownService.totals(only.transactions).expense} total`);

    // --- What the control may offer -----------------------------------------
    check('the entries follow the export rather than a fixed list',
        CurrencyService.selectionsFor(mixed).join(',') === `${ALL_CURRENCIES},EUR,JPY`
        && CurrencyService.selectionsFor(mixed.filter(t => t.currency !== 'JPY')).length === 0,
        CurrencyService.selectionsFor(mixed).join(','));
    check('a currency the export does not hold is not on offer',
        !CurrencyService.selectionsFor([...mixed, { ...mixed[0], currency: 'CHF' }]).includes('USD')
        && CurrencyService.selectionsFor([...mixed, { ...mixed[0], currency: 'CHF' }])
            .join(',') === `${ALL_CURRENCIES},CHF,EUR,JPY`);
    check('an export booked only in the target currency leaves nothing to choose',
        CurrencyService.selectionsFor([{ amount: 1, currency: DEFAULT_CURRENCY, date: '2024-02-12' }]).length === 0
        // A single foreign currency does give a choice: grouped it is converted, on its own it is not.
        && CurrencyService.selectionsFor([{ amount: 1, currency: 'JPY', date: '2024-02-12' }])
            .join(',') === `${ALL_CURRENCIES},JPY`);
    check('an empty export offers nothing at all',
        CurrencyService.selectionsFor([]).length === 0);

    // A selection outlives both the view and the loaded file.
    check('a stored selection the export cannot honour falls back to the grouped entry',
        CurrencyService.normalizeSelection('JPY', mixed) === 'JPY'
        // Gone with the file it was picked in.
        && CurrencyService.normalizeSelection('CHF', mixed) === ALL_CURRENCIES
        // Left over from the version that stored `<CODE>_<MODE>`.
        && CurrencyService.normalizeSelection('EUR_CONVERTED', mixed) === ALL_CURRENCIES
        && CurrencyService.normalizeSelection('JPY_ONLY', mixed) === ALL_CURRENCIES
        && CurrencyService.normalizeSelection(undefined, mixed) === ALL_CURRENCIES,
        [CurrencyService.normalizeSelection('CHF', mixed), CurrencyService.normalizeSelection('EUR_CONVERTED', mixed)].join(' '));
    check('and such a leftover is read as grouping, not as an empty filter',
        CurrencyService.process(mixed, 'EUR_CONVERTED', yen(3)).transactions.length === 3
        && CurrencyService.parseSelection('EUR_CONVERTED').nativeOnly === false
        && CurrencyService.parseSelection('EUR_CONVERTED').currency === DEFAULT_CURRENCY
        && CurrencyService.parseSelection(ALL_CURRENCIES).currency === DEFAULT_CURRENCY
        && CurrencyService.parseSelection('JPY').nativeOnly === true);

    // --- Rate lookup ------------------------------------------------------
    const table = {
        2024: {
            '02': { 28: { JPY: 160 } },
            '04': { 15: { JPY: 170 } }
        }
    };
    const index = rateIndex(table);

    const across = nearestRate(index, '2024-03-01T12:00:00.000Z', 'JPY');
    check('the closest rate may come from a neighbouring month, not the booking\'s own',
        across.rate === 160 && across.distanceDays === 2,
        `${across?.rate} at ${across?.distanceDays} days`);
    check('and the distance is counted in whole days to the day the rate was published',
        nearestRate(index, '2024-04-01T12:00:00.000Z', 'JPY').distanceDays === 14,
        String(nearestRate(index, '2024-04-01T12:00:00.000Z', 'JPY').distanceDays));
    check('the base currency needs no lookup and is never approximated',
        nearestRate(index, '2024-03-01T12:00:00.000Z', 'EUR').rate === 1
        && nearestRate(index, '2024-03-01T12:00:00.000Z', 'EUR').distanceDays === 0);
    check('a currency the table never mentions has no closest rate at all',
        nearestRate(index, '2024-03-01T12:00:00.000Z', 'USD') === null);

    // A rate within the limit can only lie in those three months, so all three are fetched.
    check('the months fetched surround each foreign booking',
        monthsNeeded(
            [{ currency: 'JPY', date: '2024-01-15T12:00:00.000Z' }],
            (t) => t.currency,
        ).join(' ') === '2023-12 2024-01 2024-02');
    check('and a booking in the base currency needs no month at all',
        monthsNeeded([{ currency: 'EUR', date: '2024-01-15T12:00:00.000Z' }], (t) => t.currency).length === 0);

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
