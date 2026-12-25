import { formatToGermanDate, parseGermanDate, parsePayPayDate } from '../format.js';

export function parsePayPayStatement(csvText) {
    const bankName = "PayPay";
    const lines = csvText.trim().split('\n');
    lines.shift(); // Remove header

    let minDate = null;
    let maxDate = null;

    const parseCsvLine = (line) => {
        const result = [];
        let current = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if (char === '"' && (i === 0 || line[i-1] !== '\\')) {
                inQuotes = !inQuotes;
            } else if (char === ',' && !inQuotes) {
                result.push(current.trim());
                current = '';
            } else {
                current += char;
            }
        }
        result.push(current.trim());
        return result.map(val => val.replace(/^"|"$/g, '').trim());
    };

    const items = lines.map((line, index) => {
        const columns = parseCsvLine(line);
        if (columns.length < 10) return null;

        const transactionType = columns[7];
        if (transactionType.includes('Points')) {
            return null;
        }

        const dateTimeStr = columns[0];
        const amountOutStr = columns[1];
        const amountInStr = columns[2];
        const businessName = columns[8];
        const method = columns[9];

        let amount = 0;
        if (amountOutStr && amountOutStr !== '-') {
            amount = -parseFloat(amountOutStr.replace(/,/g, ''));
        } else if (amountInStr && amountInStr !== '-') {
            amount = parseFloat(amountInStr.replace(/,/g, ''));
        }

        if (isNaN(amount) || amount === 0) {
            return null;
        }

        let description = transactionType === businessName ? transactionType : `${transactionType}: ${businessName}`;
        if (transactionType === 'Top-Up' && method && method !== '-') {
            description += ` (${method})`;
        }

        const transactionDateObj = parsePayPayDate(dateTimeStr);
        if (!transactionDateObj) return null;

        if (!minDate || transactionDateObj < minDate) minDate = transactionDateObj;
        if (!maxDate || transactionDateObj > maxDate) maxDate = transactionDateObj;

        const germanDate = formatToGermanDate(transactionDateObj);

        return {
            type: 'transaction',
            bookingDate: germanDate,
            transactionDate: germanDate,
            description: description.trim(),
            amount,
            currency: 'JPY',
            extraInfo: '',
            originalIndex: index
        };
    }).filter(Boolean);

    const dateRange = minDate && maxDate ? {
        from: formatToGermanDate(minDate),
        to: formatToGermanDate(maxDate)
    } : null;

    items.sort((a, b) => {
        const dateA = parseGermanDate(a.bookingDate);
        const dateB = parseGermanDate(b.bookingDate);
        if (dateA.getTime() !== dateB.getTime()) {
            return dateB.getTime() - dateA.getTime();
        }
        return a.originalIndex - b.originalIndex;
    });

    return { bankName, iban: 'PayPay Balance', items, dateRange };
}
