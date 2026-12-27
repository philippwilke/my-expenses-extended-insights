export const DEFAULT_CURRENCY = 'EUR';

/**
 * How far the rate that converts a booking may lie from that booking's day before the result
 * counts as approximated rather than exact. It lives here because it is a decision about
 * grouping; `monthsNeeded` sizes the rate table so that this many days are always reachable.
 */
export const APPROXIMATION_LIMIT_DAYS = 30;

/**
 * The grouped entry of the currency control. Deliberately not three letters, so it can never
 * be mistaken for a currency code - `ALL` is one in its own right.
 */
export const ALL_CURRENCIES = 'ALL_CURRENCIES';

/**
 * Brings transactions onto one footing for the figures above them.
 *
 * The selection is either a currency code or `ALL_CURRENCIES`, and picks between the two ways
 * of reading a mixed-currency export:
 *   - a code, say `JPY`, separates the currencies: only the rows booked in it are kept, and
 *     nothing is converted, so the total is a genuine total in that currency.
 *   - `ALL_CURRENCIES` groups them: every row is brought into `DEFAULT_CURRENCY` so one total
 *     covers all. Grouping in the application's base currency rather than in the export's most
 *     frequent one keeps the same tile meaning the same thing across files.
 *
 * Grouping rests on exchange rates and the table is never complete, so a grouped run also
 * reports what it had to do about the gaps:
 *   - a rate no further from the booking than `APPROXIMATION_LIMIT_DAYS` converts silently;
 *   - a rate further away still converts, but the row and every sum over it are approximated,
 *     and the row is listed in `approximated` so it can be looked at;
 *   - a currency with no published rate at all cannot be grouped and is left out of the run
 *     altogether, counted in `excluded` - leaving it in would add a foreign amount to a total
 *     as if it were already the target currency.
 */
export class CurrencyService {
    /**
     * Reads a selection. Anything that is not a bare currency code means the grouped reading:
     * that covers `ALL_CURRENCIES` and, just as importantly, a value left over from an earlier
     * session (the control once stored `EUR_CONVERTED`), which must land on a figure someone
     * can read rather than filter every row away.
     */
    static parseSelection(selection) {
        const value = String(selection ?? '').trim().toUpperCase();
        if (!/^[A-Z]{3}$/.test(value)) return { currency: DEFAULT_CURRENCY, nativeOnly: false };
        return { currency: value, nativeOnly: true };
    }

    /** The currency codes an export actually holds, in a fixed order. */
    static currenciesIn(transactions) {
        return [...new Set(transactions.map(t => this.currencyOf(t)))].sort();
    }

    /**
     * What the currency control offers for an export: the grouped entry plus one entry per
     * currency the export really holds, so a currency nobody booked is never on offer.
     *
     * An export booked entirely in `DEFAULT_CURRENCY` gets nothing to choose from: grouping
     * and separating would compute the very same figures, and a control whose second entry
     * changes no number only invites the question what it was supposed to do.
     */
    static selectionsFor(transactions) {
        const codes = this.currenciesIn(transactions);
        if (!codes.length) return [];
        if (codes.length === 1 && codes[0] === DEFAULT_CURRENCY) return [];
        return [ALL_CURRENCIES, ...codes];
    }

    /**
     * The selection to act on, given what this export can offer. A stored selection naming a
     * currency the new export does not hold would leave every view empty with no hint why, so
     * it gives way to the grouped entry - the one reading that every export supports.
     */
    static normalizeSelection(selection, transactions) {
        const options = this.selectionsFor(transactions);
        const value = String(selection ?? '').trim().toUpperCase();
        return options.includes(value) ? value : ALL_CURRENCIES;
    }

    static currencyOf(transaction) {
        return (transaction.currency || DEFAULT_CURRENCY).toUpperCase();
    }

    /**
     * @param {Array<object>} transactions
     * @param {string} selection a currency code, or `ALL_CURRENCIES`
     * @param {(isoDate: string, currency: string) =>
     *         ({rate: number, rateDate: string | null, distanceDays: number} | null)} nearestRateFor
     *        the closest published rate against the API's base currency, or null if the
     *        currency has none at all.
     * @returns {{transactions: Array<object>, approximated: Array<object>,
     *            excluded: Array<{currency: string, count: number, amount: number}>}}
     */
    static process(transactions, selection, nearestRateFor) {
        const { currency: target, nativeOnly } = this.parseSelection(selection);

        if (nativeOnly) {
            return {
                transactions: transactions
                    .filter(t => this.currencyOf(t) === target)
                    .map(t => ({ ...t, displayAmount: t.amount, rateApproximate: false })),
                approximated: [],
                excluded: []
            };
        }

        const processed = [];
        const approximated = [];
        const excluded = new Map();

        for (const t of transactions) {
            const source = this.currencyOf(t);
            if (source === target) {
                processed.push({ ...t, displayAmount: t.amount, rateApproximate: false });
                continue;
            }

            const from = nearestRateFor(t.date, source);
            const to = nearestRateFor(t.date, target);
            if (!from || !to) {
                const entry = excluded.get(source) ?? { currency: source, count: 0, amount: 0 };
                entry.count += 1;
                entry.amount += t.amount;
                excluded.set(source, entry);
                continue;
            }

            // A conversion is only as timely as its least timely input, so the further of the
            // two rates decides both the distance and which rate is named as the one used.
            const limiting = from.distanceDays >= to.distanceDays ? from : to;
            const row = {
                ...t,
                displayAmount: (t.amount / from.rate) * to.rate,
                rateApproximate: limiting.distanceDays > APPROXIMATION_LIMIT_DAYS,
                rateDistanceDays: limiting.distanceDays,
                rateDate: limiting.rateDate
            };

            processed.push(row);
            if (row.rateApproximate) approximated.push(row);
        }

        return { transactions: processed, approximated, excluded: [...excluded.values()] };
    }
}
