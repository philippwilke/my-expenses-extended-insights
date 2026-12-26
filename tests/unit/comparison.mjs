import { aggregateByYear, categoriesByDeviation, deviationOf, sharesForYear } from '../../shared/analysis/comparison.js';

const booking = (date, amount, type, category) =>
    ({ date, displayAmount: amount, type, category });

export default async function spec({ check }) {
    const bookings = [
        booking('2023-03-01', 100, 'expense', 'Essen'),
        booking('2024-03-01', 400, 'expense', 'Essen'),
        booking('2024-05-01', 50, 'expense', 'Wohnen'),
        booking('2024-06-01', 900, 'income', 'Gehalt'),
        booking('2022-01-01', 999, 'expense', 'Alt'),
    ];
    const years = ['2023', '2024'];

    const net = aggregateByYear(bookings, years, 'net');
    check('a year outside the selection is left out', net.Alt === undefined, Object.keys(net).join(','));
    check('expenses count against the net', net.Essen['2024'] === -400, net.Essen['2024']);
    check('income counts towards the net', net.Gehalt['2024'] === 900, net.Gehalt['2024']);

    const income = aggregateByYear(bookings, years, 'income');
    check(
        'comparing income ignores the expense rows entirely',
        Object.keys(income).join(',') === 'Gehalt',
        Object.keys(income).join(','),
    );

    check('the deviation is the span between the compared years',
        deviationOf({ 2023: -100, 2024: -400 }, years) === 300,
        deviationOf({ 2023: -100, 2024: -400 }, years));
    check('a year with no entry counts as zero',
        deviationOf({ 2024: -50 }, years) === 50);

    check(
        'the categories that moved most come first',
        categoriesByDeviation(net, years, 2).join(',') === 'Gehalt,Essen',
        categoriesByDeviation(net, years, 2).join(','),
    );

    const shares = sharesForYear(net, '2024');
    check('each year is ranked by size', shares.map((row) => row.category).join(',') === 'Gehalt,Essen,Wohnen',
        shares.map((row) => row.category).join(','));
    check('the shares of a year add up to one',
        Math.abs(shares.reduce((sum, row) => sum + row.share, 0) - 1) < 1e-9);
    check('a year without entries yields no rows', sharesForYear(net, '2019').length === 0);
}
