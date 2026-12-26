const POINT_METHOD = 'PayPay Point';

/** Reads the two CSV shapes this tool compares: the app export and a PayPay statement. */
export class TransactionProcessor {
    static parseCSV(text) {
        const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        if (!lines.length) return [];

        const headers = this.parseRow(lines[0]);
        return lines.slice(1).map(line => {
            const values = this.parseRow(line);
            const row = {};
            headers.forEach((header, i) => { row[header] = values[i] ?? ''; });
            return row;
        });
    }

    static parseRow(line) {
        const values = [];
        let current = '';
        let inQuotes = false;

        for (const char of line) {
            if (char === '"') inQuotes = !inQuotes;
            else if (char === ',' && !inQuotes) { values.push(current.trim()); current = ''; }
            else current += char;
        }
        values.push(current.trim());
        return values;
    }

    static normalizeApp(rows) {
        return rows.map(row => {
            const income = parseFloat(row['Income']) || 0;
            const expense = parseFloat(row['Expense']) || 0;
            return {
                date: row['Date'] ?? '',
                payee: row['Payee/Payer'] ?? '',
                amount: Math.abs(income || expense),
                isIncome: income > 0
            };
        }).filter(t => t.amount !== 0);
    }

    static normalizeStatement(rows) {
        return rows
            // Rows booked entirely in points have no cash counterpart in the app.
            .filter(row => row['Method'] !== POINT_METHOD)
            .map(row => this.toStatementItem(row))
            .filter(item => item !== null);
    }

    static toStatementItem(row) {
        const date = this.parseDate(row['Date & Time']);
        if (!date) return null;

        const outgoing = this.parseAmount(row['Amount Outgoing (Yen)']);
        const incoming = this.parseAmount(row['Amount Incoming (Yen)']);
        const amount = Math.abs(incoming || outgoing);
        if (amount === 0) return null;

        return {
            date: `${date.day}.${date.month}.${date.year.slice(-2)}`,
            monthKey: `${date.month}.${date.year}`,
            payee: row['Business Name'] ?? '',
            amount,
            isIncome: incoming > 0,
            id: row['Transaction ID'] ?? '',
            pointsSaved: this.parsePointsSpent(row['Method'] ?? '')
        };
    }

    /** "2024/03/15 12:30" -> { year, month, day }, padded. */
    static parseDate(value) {
        const parts = (value ?? '').split(' ')[0].split('/');
        if (parts.length !== 3 || parts.some(part => !part)) return null;
        const [year, month, day] = parts;
        return { year, month: month.padStart(2, '0'), day: day.padStart(2, '0') };
    }

    static parseAmount(value) {
        return parseFloat(String(value ?? '').replace(/,/g, '')) || 0;
    }

    /** A part-points payment reads "PayPay Point (1,200yen)". */
    static parsePointsSpent(method) {
        const match = method.match(/PayPay Point \((\d[\d,]*)\s*yen\)/i);
        return match ? parseInt(match[1].replace(/,/g, ''), 10) : 0;
    }
}
