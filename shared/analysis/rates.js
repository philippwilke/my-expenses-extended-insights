import { DEFAULT_CURRENCY } from './CurrencyService.js'

const DAY_MS = 24 * 60 * 60 * 1000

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

/** Local midnight, so a distance counts whole calendar days and never hours. */
function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/**
 * The table turned into one time-sorted list of published rates per currency, so looking a
 * booking up is a binary search instead of a walk over every day the table holds.
 *
 * @param {object} table year -> month -> day -> currency
 * @returns {Map<string, Array<{time: number, rate: number}>>}
 */
export function rateIndex(table) {
    /** @type {Map<string, Array<{time: number, rate: number}>>} */
    const byCurrency = new Map()

    for (const [year, months] of Object.entries(table ?? {})) {
        for (const [month, days] of Object.entries(months ?? {})) {
            for (const [day, rates] of Object.entries(days ?? {})) {
                const time = startOfDay(new Date(Number(year), Number(month) - 1, Number(day)))
                if (!Number.isFinite(time)) continue
                for (const [currency, rate] of Object.entries(rates ?? {})) {
                    if (!rate) continue
                    if (!byCurrency.has(currency)) byCurrency.set(currency, [])
                    byCurrency.get(currency).push({ time, rate })
                }
            }
        }
    }

    for (const published of byCurrency.values()) published.sort((a, b) => a.time - b.time)
    return byCurrency
}

/**
 * The published rate closest in time to a booking.
 *
 * The table is day-granular even though it is fetched a month at a time, so "closest" is the
 * plain calendar-day difference between the booking's day and the day the rate was published:
 * no month has to be reduced to a midpoint, and a rate from a neighbouring month competes
 * with one from the booking's own month on the same footing.
 *
 * @param {Map<string, Array<{time: number, rate: number}>>} index from `rateIndex`
 * @returns {{rate: number, rateDate: string | null, distanceDays: number} | null}
 *          null when the currency has no published rate at all.
 */
export function nearestRate(index, dateString, currency) {
    // Rates are published against the base currency, so it converts to itself at any date.
    if (!currency || currency === DEFAULT_CURRENCY) {
        return { rate: 1, rateDate: null, distanceDays: 0 }
    }

    const published = index?.get(currency)
    if (!published?.length) return null

    const target = startOfDay(new Date(dateString))
    if (!Number.isFinite(target)) return null

    let low = 0
    let high = published.length
    while (low < high) {
        const middle = (low + high) >> 1
        if (published[middle].time < target) low = middle + 1
        else high = middle
    }

    const closest = [published[low - 1], published[low]]
        .filter(Boolean)
        .reduce((best, entry) =>
            Math.abs(entry.time - target) < Math.abs(best.time - target) ? entry : best)

    return {
        rate: closest.rate,
        rateDate: new Date(closest.time).toISOString(),
        distanceDays: Math.round(Math.abs(closest.time - target) / DAY_MS),
    }
}

/**
 * The distinct year-month pairs whose rates a set of transactions needs, each with the month
 * before and the month after it.
 *
 * A day within the 30-day approximation limit of a booking cannot lie outside those three months
 * - 30 days before the 1st still falls into the previous month, 30 days after the 31st into
 * the next - so loading them is exactly what makes "the closest rate, and is it within the
 * limit" answerable for a booking near a month boundary.
 */
export function monthsNeeded(transactions, currencyOf) {
    const months = new Set()

    for (const transaction of transactions) {
        if (currencyOf(transaction) === DEFAULT_CURRENCY) continue
        const date = new Date(transaction.date)
        if (!Number.isFinite(date.getTime())) continue

        for (const offset of [-1, 0, 1]) {
            const shifted = new Date(date.getFullYear(), date.getMonth() + offset, 1)
            months.add(`${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}`)
        }
    }

    return [...months].sort()
}
