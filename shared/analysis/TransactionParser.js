import { DEFAULT_CURRENCY } from './CurrencyService.js';

const UNCATEGORIZED = 'Unkategorisiert';
const CATEGORY_SEPARATOR = ' > ';

const COLUMN_ALIASES = {
    date: ['date', 'datum'],
    amount: ['amount', 'betrag', 'summe'],
    currency: ['currency', 'währung', 'curr'],
    // In order of preference, not of appearance: a My Expenses export carries both a payee
    // and a description, and the description is the text that was actually typed.
    description: ['description', 'verwendungszweck', 'payee']
};

// My Expenses exports the hierarchy either as one "Category" column holding
// "Wohnen > Miete", or as separate level columns. Both are read.
const CATEGORY_ALIASES = ['category', 'kategorie'];
const SUBCATEGORY_PREFIXES = ['sub', 'unter'];

export class TransactionParser {
    /**
     * @returns {{ transactions: Array, error: string|null }} `error` is a
     *          translation key describing why nothing could be read.
     */
    static parse(csvText) {
        const lines = csvText.trim().split(/\r?\n/);
        if (lines.length < 2) return { transactions: [], error: 'emptyCsvError' };

        const delimiter = this.#detectDelimiter(lines[0]);
        const headers = this.#parseRow(lines[0], delimiter).map(h => h.toLowerCase());
        const columns = this.#locateColumns(headers);

        if (!this.#hasRequiredColumns(columns)) {
            return { transactions: [], error: 'csvMissingColumns' };
        }

        const transactions = lines.slice(1)
            .map((line, i) => this.#toTransaction(this.#parseRow(line, delimiter), columns, i))
            .filter(Boolean);

        return { transactions, error: transactions.length ? null : 'emptyCsvError' };
    }

    static #locateColumns(headers) {
        // Each alias is tried across every header before the next one, so the preference is
        // the list's, not the file's column order.
        const locate = (aliases) => {
            for (const alias of aliases) {
                const index = headers.findIndex(header => header.includes(alias));
                if (index !== -1) return index;
            }
            return -1;
        };

        const columns = Object.fromEntries(
            Object.entries(COLUMN_ALIASES).map(([name, aliases]) => [name, locate(aliases)])
        );
        // "Income"/"Expense" are matched exactly - "amount" style aliases would
        // also hit them and pick the wrong column.
        columns.income = headers.indexOf('income');
        columns.expense = headers.indexOf('expense');
        columns.categoryLevels = this.#locateCategoryLevels(headers);
        return columns;
    }

    /**
     * Indexes of the category columns, outermost level first. A "Subcategory"
     * header also contains "category", so the levels are told apart by prefix
     * rather than by taking the first match.
     */
    static #locateCategoryLevels(headers) {
        const matches = headers
            .map((header, index) => ({ header, index }))
            .filter(({ header }) => CATEGORY_ALIASES.some(alias => header.includes(alias)));

        const isSublevel = ({ header }) => SUBCATEGORY_PREFIXES.some(prefix => header.startsWith(prefix));
        return [...matches.filter(m => !isSublevel(m)), ...matches.filter(isSublevel)]
            .map(({ index }) => index);
    }

    static #hasRequiredColumns(columns) {
        const hasAmount = columns.amount !== -1 || (columns.income !== -1 && columns.expense !== -1);
        return columns.date !== -1 && hasAmount;
    }

    static #toTransaction(values, columns, index) {
        const date = this.#parseDate(values[columns.date]);
        if (!date) return null;

        const { amount, type } = this.#parseAmount(values, columns);
        if (amount === 0) return null;

        return {
            id: `t-${index}`,
            date: date.toISOString(),
            amount,
            type,
            currency: this.#valueAt(values, columns.currency).toUpperCase() || DEFAULT_CURRENCY,
            ...this.#parseCategoryPath(values, columns.categoryLevels),
            description: this.#valueAt(values, columns.description)
        };
    }

    static #parseAmount(values, columns) {
        if (columns.income !== -1 && columns.expense !== -1) {
            const income = this.#parseNumeric(values[columns.income]);
            if (income > 0) return { amount: income, type: 'income' };
            return { amount: Math.abs(this.#parseNumeric(values[columns.expense])), type: 'expense' };
        }

        const value = this.#parseNumeric(values[columns.amount]);
        return { amount: Math.abs(value), type: value >= 0 ? 'income' : 'expense' };
    }

    /**
     * @returns {{ category: string, subcategory: string, categoryPath: string[] }}
     *          `category` is the top level, kept stable so existing filters and
     *          colours do not shift when a file carries deeper levels.
     */
    static #parseCategoryPath(values, levelColumns) {
        const path = levelColumns
            .flatMap(index => this.#valueAt(values, index).split(CATEGORY_SEPARATOR))
            .map(level => level.trim())
            .filter(Boolean);

        if (path.length === 0) return { category: UNCATEGORIZED, subcategory: '', categoryPath: [UNCATEGORIZED] };
        return { category: path[0], subcategory: path[1] ?? '', categoryPath: path };
    }

    static #valueAt(values, index) {
        return index === -1 ? '' : (values[index] ?? '').trim();
    }

    static #detectDelimiter(headerLine) {
        return headerLine.includes(';') ? ';' : ',';
    }

    static #parseRow(row, delimiter) {
        const splitOutsideQuotes = new RegExp(`${delimiter}(?=(?:[^"]*"[^"]*")*[^"]*$)`);
        return row.split(splitOutsideQuotes).map(v => v.replace(/^"|"$/g, '').trim());
    }

    static #parseNumeric(value) {
        if (!value) return 0;
        const clean = value.replace(/[^0-9,.-]/g, '');
        const normalized = clean.includes(',') && clean.includes('.')
            ? clean.replace(/\./g, '').replace(',', '.')  // 1.234,56
            : clean.replace(',', '.');
        const parsed = parseFloat(normalized);
        return Number.isFinite(parsed) ? parsed : 0;
    }

    /** Accepts dd.MM.yy(yy), dd/MM/yyyy and yyyy-MM-dd. Returns null if unusable. */
    static #parseDate(value) {
        const parts = String(value ?? '').split(/[./-]/);
        if (parts.length !== 3 || parts.some(part => !part)) return null;

        let [day, month, year] = parts;
        if (day.length === 4) [year, month, day] = parts;
        if (year.length === 2) year = `20${year}`;

        // Midday keeps the calendar day stable across time zones.
        const date = new Date(Number(year), Number(month) - 1, Number(day), 12, 0, 0);
        return Number.isNaN(date.getTime()) ? null : date;
    }
}
