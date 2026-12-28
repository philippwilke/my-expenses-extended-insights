const WEEKS_IN_SHORT_TIMEFRAME = 5

const monthKey = (date) =>
    `${String(date.getMonth() + 1).padStart(2, '0')}.${date.getFullYear()}`

/** Reduce rather than spread - a large export would overflow the argument list. */
function extremeTimestamp(transactions, pick) {
    return transactions.reduce((best, transaction) => {
        const time = new Date(transaction.date).getTime()
        if (!Number.isFinite(time)) return best
        return best === null ? time : pick(best, time)
    }, null)
}

/** The last day the chart runs to: the newest booking, never past today. */
function rangeEnd(transactions) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const latest = extremeTimestamp(transactions, Math.max)
    return latest === null ? today : new Date(Math.min(latest, today.getTime()))
}

function weeklyPeriods(end) {
    const periods = []
    const cursor = new Date(end)
    cursor.setDate(cursor.getDate() - 7 * (WEEKS_IN_SHORT_TIMEFRAME - 1))

    for (let week = 0; week < WEEKS_IN_SHORT_TIMEFRAME; week++) {
        const start = new Date(cursor)
        const stop = new Date(cursor)
        stop.setDate(cursor.getDate() + 7)
        periods.push({
            key: `w-${start.getTime()}`,
            label: `${String(start.getDate()).padStart(2, '0')}.${String(start.getMonth() + 1).padStart(2, '0')}.`,
            start,
            end: stop,
        })
        cursor.setDate(cursor.getDate() + 7)
    }
    return periods
}

/**
 * The buckets a timeframe is drawn in: weeks for a single month, months otherwise. Their keys
 * are what every sum below is grouped by, so the buckets and the sums can never disagree.
 */
export function periodsFor(transactions, timeframe) {
    const end = rangeEnd(transactions)
    if (timeframe === '1m') return weeklyPeriods(end)

    let start
    if (timeframe === 'max') {
        const earliest = extremeTimestamp(transactions, Math.min)
        start = earliest === null ? new Date(end) : new Date(earliest)
        start.setDate(1)
    } else {
        const count = parseInt(timeframe, 10)
        start = timeframe.endsWith('y')
            ? new Date(end.getFullYear() - count, end.getMonth(), 1)
            : new Date(end.getFullYear(), end.getMonth() - count + 1, 1)
    }

    const periods = []
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1)
    const lastMonth = new Date(end.getFullYear(), end.getMonth(), 1)
    while (cursor <= lastMonth) {
        const key = monthKey(cursor)
        periods.push({ key, label: key, month: cursor.getMonth(), year: cursor.getFullYear() })
        cursor.setMonth(cursor.getMonth() + 1)
    }
    return periods
}

function periodOf(date, periods, byKey, timeframe) {
    if (timeframe === '1m') {
        return periods.find((period) => date >= period.start && date < period.end) ?? null
    }
    return byKey.get(monthKey(date)) ?? null
}

const signedAmount = (transaction) =>
    transaction.type === 'income' ? transaction.displayAmount : -transaction.displayAmount

function forEachInPeriod(transactions, periods, timeframe, visit) {
    const byKey = new Map(periods.map((period) => [period.key, period]))
    for (const transaction of transactions) {
        const period = periodOf(new Date(transaction.date), periods, byKey, timeframe)
        if (period) visit(period, transaction)
    }
}

export function sumByPeriod(transactions, periods, timeframe) {
    const totals = new Map()
    forEachInPeriod(transactions, periods, timeframe, (period, transaction) => {
        totals.set(period.key, (totals.get(period.key) ?? 0) + signedAmount(transaction))
    })
    return totals
}

export function sumByPeriodAndCategory(transactions, periods, timeframe) {
    const totals = new Map(periods.map((period) => [period.key, new Map()]))
    forEachInPeriod(transactions, periods, timeframe, (period, transaction) => {
        const byCategory = totals.get(period.key)
        byCategory.set(
            transaction.category,
            (byCategory.get(transaction.category) ?? 0) + signedAmount(transaction),
        )
    })
    return totals
}

/** What the running total stood at before the first bucket, so a cumulative line starts true. */
export function netBefore(transactions, period) {
    if (!period) return 0
    const start = (period.start ?? new Date(period.year, period.month, 1)).getTime()
    return transactions
        .filter((transaction) => new Date(transaction.date).getTime() < start)
        .reduce((total, transaction) => total + signedAmount(transaction), 0)
}

/**
 * The palette has a fixed number of slots and they are never cycled, so only the largest
 * categories get one of their own; the rest share a single "Other" line.
 */
export function splitSeries(categories, netByPeriod, periods, slots) {
    if (categories.length <= slots) return { named: categories, folded: [] }

    const weight = (category) => periods.reduce(
        (sum, period) => sum + Math.abs(netByPeriod.get(period.key)?.get(category) ?? 0), 0)

    const ranked = [...categories].sort((a, b) => weight(b) - weight(a))
    return { named: ranked.slice(0, slots - 1), folded: ranked.slice(slots - 1) }
}
