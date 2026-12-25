/**
 * The span of time immediately before the selected one, used for the
 * "versus previous" deltas. With no period selected there is nothing to
 * compare against, and the deltas stay hidden rather than inventing a baseline.
 */
export class PeriodService {
    static hasComparablePeriod(filters) {
        return filters.year !== 'all';
    }

    static previous(transactions, filters) {
        if (!this.hasComparablePeriod(filters)) return [];

        const year = Number(filters.year);
        if (filters.month === 'all') {
            return transactions.filter(t => new Date(t.date).getFullYear() === year - 1);
        }

        const target = new Date(year, Number(filters.month) - 2, 1);
        return transactions.filter(t => {
            const date = new Date(t.date);
            return date.getFullYear() === target.getFullYear() && date.getMonth() === target.getMonth();
        });
    }
}
