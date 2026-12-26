/**
 * A My Expenses export of the size a real archive reaches, built rather than committed: the
 * file is half a megabyte and says nothing a generator does not. The sequence is seeded, so
 * every run produces exactly the same export.
 */
const CATEGORIES = [
    ['Wohnen', ['Miete', 'Strom', 'Internet', 'Versicherung']],
    ['Lebensmittel', ['Wocheneinkauf', 'Unterwegs', 'Baeckerei']],
    ['Transport', ['Oeffentlich', 'Auto', 'Fahrrad']],
    ['Freizeit', ['Essen gehen', 'Kino', 'Buecher', 'Sport']],
    ['Gesundheit', ['Medikamente', 'Arzt']],
    ['Einkommen', ['Gehalt', 'Nebeneinkunft']],
    ['Bildung', ['Kurse', 'Material']],
    ['Kleidung', ['Alltag', 'Schuhe']],
    ['Technik', ['Geraete', 'Abos']],
    ['Reisen', ['Flug', 'Unterkunft', 'Verpflegung']],
];

const HEADER = 'Date,Time,Payee/Payer,Income,Expense,Currency,Category,Subcategory,Description';
const DAY_MS = 86_400_000;

export function largeExport(count = 8000) {
    let seed = 42;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

    const start = new Date('2019-01-01').getTime();
    const rows = [HEADER];

    for (let index = 0; index < count; index++) {
        const date = new Date(start + Math.floor(random() * 2200) * DAY_MS);
        const day = String(date.getDate()).padStart(2, '0');
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const year = String(date.getFullYear()).slice(2);

        const [category, subcategories] = CATEGORIES[Math.floor(random() * CATEGORIES.length)];
        const subcategory = subcategories[Math.floor(random() * subcategories.length)];
        const isIncome = category === 'Einkommen';
        const amount = (random() * (isIncome ? 3000 : 400) + 5).toFixed(2);

        rows.push([
            `${day}.${month}.${year}`, '12:00', `Zahlung ${index}`,
            isIncome ? amount : '', isIncome ? '' : amount,
            random() < 0.08 ? 'JPY' : 'EUR',
            category, subcategory, `Buchung ${index}`,
        ].join(','));
    }

    return `${rows.join('\n')}\n`;
}
