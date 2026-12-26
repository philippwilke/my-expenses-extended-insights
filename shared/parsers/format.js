/** Date and amount helpers shared by the statement parsers. */

export function parseGermanDate(str) {
    if (!str) return null;
    const [day, month, year] = str.split('.');
    return new Date(year, month - 1, day);
}

export function parsePayPayDate(str) {
    if (!str) return null;
    const parts = str.split(' ')[0].split('/');
    if (parts.length !== 3) return null;
    const [year, month, day] = parts;
    return new Date(year, month - 1, day);
}

export function formatToGermanDate(date) {
    if (!date) return '';
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${day}.${month}.${year}`;
}

export function formatToInputDate(date) {
    if (!date) return '';
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

/**
 * The span that actually covers a statement's bookings.
 *
 * A statement's declared period is not always it: a booking can carry a value date before the
 * period starts, and prefilling the filter from the declared period then hides a booking the
 * statement plainly contains, with nothing on screen to say so. The entries decide, and the
 * declared period only fills in when none of them carries a date.
 */
export function coveringRange(items, declared) {
    const days = (items ?? [])
        .map((item) => parseGermanDate(item.transactionDate || item.bookingDate))
        .filter(Boolean)
        .sort((a, b) => a - b);

    const fallback = declared
        ? { from: parseGermanDate(declared.from), to: parseGermanDate(declared.to) }
        : null;

    if (!days.length) return fallback;

    return {
        from: fallback?.from && fallback.from < days[0] ? fallback.from : days[0],
        to: fallback?.to && fallback.to > days[days.length - 1] ? fallback.to : days[days.length - 1]
    };
}
