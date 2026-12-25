const OTHER_KEY = '__other__';

/**
 * Aggregates transactions into the ranked levels the cashflow drill-down and the
 * dashboard bars are built from. A level is one step of `categoryPath`, so the
 * same function serves every depth.
 */
export class BreakdownService {
    static totals(transactions) {
        let income = 0;
        let expense = 0;
        for (const t of transactions) {
            if (t.type === 'income') income += t.displayAmount;
            else expense += t.displayAmount;
        }
        return { income, expense, net: income - expense };
    }

    /** Transactions whose category path starts with `path`. */
    static atPath(transactions, path) {
        if (path.length === 0) return transactions;
        return transactions.filter(t => path.every((level, i) => this.#levelAt(t, i) === level));
    }

    /**
     * The next level below `path`, ranked by amount.
     * @returns {Array<{key,path,total,share,count,hasChildren}>}
     */
    static childrenOf(transactions, { path = [], type } = {}) {
        const scoped = this.atPath(transactions, path)
            .filter(t => !type || t.type === type);

        const groups = new Map();
        for (const t of scoped) {
            const key = this.#levelAt(t, path.length) ?? '';
            if (!groups.has(key)) groups.set(key, { total: 0, count: 0, deeper: false });
            const group = groups.get(key);
            group.total += t.displayAmount;
            group.count += 1;
            group.deeper ||= (t.categoryPath?.length ?? 1) > path.length + 1;
        }

        const sum = [...groups.values()].reduce((a, g) => a + g.total, 0);
        return [...groups.entries()]
            .map(([key, group]) => ({
                key,
                path: [...path, key],
                total: group.total,
                share: sum > 0 ? group.total / sum : 0,
                count: group.count,
                hasChildren: group.deeper && key !== ''
            }))
            .sort((a, b) => b.total - a.total);
    }

    /**
     * Keeps the largest `max` entries and folds the tail into one "Other" row,
     * so a chart never needs a ninth categorical colour.
     */
    static fold(items, max, label) {
        if (items.length <= max) return items;

        const kept = items.slice(0, max - 1);
        const tail = items.slice(max - 1);
        return [...kept, {
            key: OTHER_KEY,
            label,
            path: null,
            total: tail.reduce((a, i) => a + i.total, 0),
            share: tail.reduce((a, i) => a + i.share, 0),
            count: tail.reduce((a, i) => a + i.count, 0),
            hasChildren: false,
            folded: tail.length
        }];
    }

    static isOther(item) {
        return item.key === OTHER_KEY;
    }

    static #levelAt(transaction, depth) {
        return transaction.categoryPath?.[depth];
    }
}
