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
