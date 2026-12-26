export const DEFAULT_CURRENCY = 'EUR';

/**
 * How far the rate that converts a booking may lie from that booking's day before the result
 * counts as approximated rather than exact. It lives here because it is a decision about
 * grouping; `monthsNeeded` sizes the rate table so that this many days are always reachable.
 */
export const APPROXIMATION_LIMIT_DAYS = 30;

/**
 * Brings transactions onto one footing for the figures above them.
 *
 * The selection is encoded as `<CURRENCY>_<MODE>` and picks between the two ways of reading a
 * mixed-currency export:
 *   - `EUR_ONLY` separates the currencies: only the rows booked in EUR are kept, and nothing
 *     is converted, so the total is a genuine EUR total.
 *   - `EUR_CONVERTED` groups them: every row is brought into EUR so one total covers all.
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
    static parseSelection(selection) {
        const [currency, mode] = String(selection ?? '').split('_');
        return {
            currency: (currency || DEFAULT_CURRENCY).toUpperCase(),
            nativeOnly: mode === 'ONLY'
        };
    }

    static currencyOf(transaction) {
        return (transaction.currency || DEFAULT_CURRENCY).toUpperCase();
    }

    /**
     * @param {Array<object>} transactions
     * @param {string} selection e.g. `EUR_CONVERTED`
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
