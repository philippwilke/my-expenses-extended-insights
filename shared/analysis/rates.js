import { DEFAULT_CURRENCY } from './CurrencyService.js'

/**
 * Folds the API's answers - a whole year, or one month - into one
 * year -> month -> day -> currency table.
 */
export function mergeRates(table, responses) {
    const merged = structuredClone(table ?? {})

    for (const response of [responses].flat()) {
        const year = response?.metadata?.year
        if (!year) continue
        merged[year] ??= {}

        if (response.days) {
            const month = response.metadata.month
            merged[year][month] ??= {}
            for (const [day, data] of Object.entries(response.days)) {
                merged[year][month][day] = data.rates
            }
        } else if (response.months) {
            for (const [month, days] of Object.entries(response.months)) {
                merged[year][month] ??= {}
                for (const [day, data] of Object.entries(days)) {
                    merged[year][month][day] = data.rates
                }
            }
        }
    }

    return merged
}

/** Weekends and holidays have no published rate, so the closest day stands in. */
function nearestDay(month, day) {
    const days = Object.keys(month).sort()
    if (!days.length) return null
    const target = Number(day)
    return month[days.reduce((best, current) =>
        Math.abs(Number(current) - target) < Math.abs(Number(best) - target) ? current : best)]
}

export function rateFor(table, dateString, currency) {
    if (!currency || currency === DEFAULT_CURRENCY) return 1

    // Transactions carry a local calendar day, so the lookup must use local parts.
    const date = new Date(dateString)
    const month = table?.[String(date.getFullYear())]?.[String(date.getMonth() + 1).padStart(2, '0')]
    if (!month) return null

    const day = String(date.getDate()).padStart(2, '0')
    return (month[day] ?? nearestDay(month, day))?.[currency] ?? null
}

/** The distinct year-month pairs whose rates a set of transactions needs. */
export function monthsNeeded(transactions, currencyOf) {
    return [...new Set(
        transactions
            .filter((transaction) => currencyOf(transaction) !== DEFAULT_CURRENCY)
            .map((transaction) => {
                const date = new Date(transaction.date)
                return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
            }),
    )].sort()
}
