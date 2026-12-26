import {
    netBefore, periodsFor, splitSeries, sumByPeriod, sumByPeriodAndCategory,
} from '../../shared/analysis/timeline.js';

const booking = (date, amount, type = 'expense', category = 'Essen') =>
    ({ date, displayAmount: amount, type, category });

export default async function spec({ check }) {
    const across = [
        booking('2024-01-15', 100),
        booking('2024-02-10', 50),
        booking('2024-02-20', 200, 'income'),
        booking('2024-03-05', 30, 'expense', 'Wohnen'),
    ];

    const months = periodsFor(across, 'max');
    check(
        'the buckets span every month the data touches',
        months.map((period) => period.key).join(' ') === '01.2024 02.2024 03.2024',
        months.map((period) => period.key).join(' '),
    );

    const totals = sumByPeriod(across, months, 'max');
    check('income counts up and expenses count down', totals.get('02.2024') === 150, totals.get('02.2024'));

    const byCategory = sumByPeriodAndCategory(across, months, 'max');
    check(
        'a bucket keeps its categories apart',
        byCategory.get('03.2024').get('Wohnen') === -30
        && byCategory.get('03.2024').get('Essen') === undefined,
        [...byCategory.get('03.2024').entries()].join(','),
    );

    check(
        'the running total starts from what came before the first bucket',
        netBefore(across, months[1]) === -100,
        netBefore(across, months[1]),
    );
    check('nothing comes before the very first bucket', netBefore(across, months[0]) === 0);

    // A single month is drawn in weeks, which are counted back from the newest booking.
    const weeks = periodsFor([booking('2024-02-20', 10)], '1m');
    check('a single month gives five weekly buckets', weeks.length === 5, weeks.length);
    check(
        'the weekly buckets run forward and do not overlap',
        weeks.every((week, index) => index === 0 || +week.start === +weeks[index - 1].end),
    );

    const inWeeks = sumByPeriod([booking('2024-02-20', 10)], weeks, '1m');
    check('a booking lands in the week that contains it', inWeeks.get(weeks.at(-1).key) === -10,
        [...inWeeks.entries()].join(','));

    // The palette is never cycled, so a ninth category shares one folded line.
    const many = Array.from({ length: 10 }, (_, index) => `Kategorie ${index}`);
    const weights = new Map([['m', new Map(many.map((name, index) => [name, index + 1]))]]);
    const { named, folded } = splitSeries(many, weights, [{ key: 'm' }], 8);
    check('only as many categories as the palette has slots get a line of their own',
        named.length === 7 && folded.length === 3, `${named.length}/${folded.length}`);
    check('the largest categories keep their own line',
        named[0] === 'Kategorie 9' && folded.includes('Kategorie 0'), named.join(','));
    check('a small set is never folded', splitSeries(['a', 'b'], weights, [{ key: 'm' }], 8).folded.length === 0);
}
