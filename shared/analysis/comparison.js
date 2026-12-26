/** What a transaction contributes, depending on what is being compared. */
function valueOf(transaction, type) {
    if (type === 'income') return transaction.type === 'income' ? transaction.displayAmount : 0
    if (type === 'expenses') return transaction.type === 'expense' ? transaction.displayAmount : 0
    return transaction.type === 'income' ? transaction.displayAmount : -transaction.displayAmount
}

/**
 * category -> year -> amount, for the chosen years only. A category that contributes nothing
 * in any of them never appears, so the chart has no empty rows.
 * @param {Array<object>} transactions
 * @param {string[]} years
 * @param {'net' | 'income' | 'expenses'} type
 * @returns {Record<string, Record<string, number>>}
 */
export function aggregateByYear(transactions, years, type) {
    /** @type {Record<string, Record<string, number>>} */
    const result = {}

    for (const transaction of transactions) {
        const year = String(new Date(transaction.date).getFullYear())
        if (!years.includes(year)) continue

        const value = valueOf(transaction, type)
        if (value === 0) continue

        result[transaction.category] ??= {}
        result[transaction.category][year] = (result[transaction.category][year] ?? 0) + value
    }

    return result
}

/**
 * How far a category's years lie apart - the measure the deviation chart ranks by.
 * @param {Record<string, number>} byYear
 * @param {string[]} years
 */
export function deviationOf(byYear, years) {
    const values = years.map((year) => byYear[year] ?? 0)
    return Math.max(...values) - Math.min(...values)
}

/**
 * @param {Record<string, Record<string, number>>} aggregated
 * @param {string[]} years
 * @param {number} limit
 * @returns {string[]}
 */
export function categoriesByDeviation(aggregated, years, limit) {
    return Object.keys(aggregated)
        .map((category) => ({ category, deviation: deviationOf(aggregated[category], years) }))
        .sort((a, b) => b.deviation - a.deviation)
        .slice(0, limit)
        .map((entry) => entry.category)
}

/**
 * One year's categories, largest first, with each one's share of that year.
 * @param {Record<string, Record<string, number>>} aggregated
 * @param {string} year
 * @returns {Array<{category: string, total: number, share: number}>}
 */
export function sharesForYear(aggregated, year) {
    const entries = Object.entries(aggregated)
        .map(([category, byYear]) => ({ category, total: Math.abs(byYear[year] ?? 0) }))
        .filter((entry) => entry.total > 0)
        .sort((a, b) => b.total - a.total)

    const whole = entries.reduce((sum, entry) => sum + entry.total, 0) || 1
    return entries.map((entry) => ({ ...entry, share: entry.total / whole }))
}
