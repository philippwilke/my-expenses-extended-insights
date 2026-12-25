import { parseGermanDate } from '../format.js';

export function parseHanseaticBankStatement(text) {
    const bankName = "Hanseatic Bank";
    const ibanMatch = text.match(/IBAN:\s*(DE\d{20})/);
    const iban = ibanMatch ? ibanMatch[1] : 'N/A';
    const dateRangeMatch = text.match(/Abrechnungszeitraum:\s*(\d{2}\.\d{2}\.\d{4})\s*-\s*(\d{2}\.\d{2}\.\d{4})/);
    const dateRange = dateRangeMatch ? { from: dateRangeMatch[1], to: dateRangeMatch[2] } : null;

    let allItems = [];

    let content = text.substring(text.indexOf('Umsätze'));
    content = content.replace(/\s+/g, ' ');

    const balanceRegex = /(Alter Saldo|Neuer Saldo|Übertrag Saldo(?: auf Seite \d+| von Seite \d+)?)\s*(-?[\d.]*,\d{2})/g;
    let balanceMatch;
    while ((balanceMatch = balanceRegex.exec(content))) {
        allItems.push({
            type: 'balance',
            description: balanceMatch[1].trim(),
            amount: parseFloat(balanceMatch[2].trim().replace(/\./g, '').replace(',', '.')),
            currency: 'EUR',
            originalIndex: balanceMatch.index
        });
    }

    const blocks = content.matchAll(/(\d{2}\.\d{2}\.\d{4}.*?)(?=\s\d{2}\.\d{2}\.\d{4}|\s*(?:Alter|Neuer|Übertrag)\s*Saldo|$)/g);

    for (const blockMatch of blocks) {
        const fullBlock = blockMatch[0].trim();
        const originalIndex = blockMatch.index;
        if (!fullBlock) continue;

        const amountMatches = [...fullBlock.matchAll(/-?[\d.]*,\d{2}/g)];
        if (amountMatches.length === 0) continue;

        const euroAmountMatch = amountMatches[amountMatches.length - 1];
        const amount = parseFloat(euroAmountMatch[0].replace(/\./g, '').replace(',', '.'));

        if (allItems.some(item => Math.abs(item.originalIndex - originalIndex) < 20 && item.amount === amount)) {
            continue;
        }

        const dateMatches = [...fullBlock.matchAll(/\d{2}\.\d{2}\.\d{4}/g)];
        if (!dateMatches.length) continue;

        const bookingDate = dateMatches[0][0];
        let transactionDate = bookingDate;
        if (dateMatches.length > 1 && (dateMatches[1].index - dateMatches[0].index) < 20) {
            transactionDate = dateMatches[1][0];
        }

        const descriptionStart = fullBlock.indexOf(transactionDate) + 10;
        const descriptionEnd = euroAmountMatch.index;
        if (descriptionStart >= descriptionEnd) continue;

        const descriptionPart = fullBlock.substring(descriptionStart, descriptionEnd).trim();

        let extraInfo = '';
        const currencyMatch = descriptionPart.match(/(\d{1,3}(?:.\d{3})*,\d{2})\s+([A-Z]{3})/);
        if (currencyMatch) {
            const originalAmount = currencyMatch[1];
            const originalCurrency = currencyMatch[2];
            const rateMatch = descriptionPart.match(/Umrechnungskurs:?\s*([\d.,]+)/);
            extraInfo = `Original: ${originalAmount} ${originalCurrency}`;
            if (rateMatch) {
                extraInfo += ` (Kurs: ${rateMatch[1]})`;
            }
        }

        let cleanDescription = descriptionPart
            .replace(/Kartenumsatz|Gutschrift/, '')
            .replace(/Kartenabrechnung\s*[\d/]+/, 'Kartenabrechnung')
            .replace(/\s+\d{1,3}(?:.\d{3})*,\d{2}\s+[A-Z]{3}.*/, '')
            .replace(/\s+\d{4}$/, '')
            .trim();

        if (!cleanDescription) continue;

        allItems.push({
            type: 'transaction',
            bookingDate,
            transactionDate,
            description: cleanDescription,
            amount,
            currency: 'EUR',
            extraInfo,
            originalIndex
        });
    }

    const uniqueItems = [];
    const seen = new Set();
    allItems.forEach(item => {
        const key = item.type === 'transaction'
            ? `${item.bookingDate}-${item.transactionDate}-${item.amount}-${item.description.substring(0, 20)}`
            : `${item.description}-${item.amount}`;
        if (!seen.has(key)) {
            uniqueItems.push(item);
            seen.add(key);
        }
    });

    let consolidatedItems = [];
    let transferSaldoFound = false;
    uniqueItems.forEach(item => {
        if (item.description && item.description.startsWith('Übertrag Saldo')) {
            if (!transferSaldoFound) {
                // A parser reports what it found; translating it is the view's job.
                consolidatedItems.push({ ...item, description: '', descriptionKey: 'interimBalance' });
                transferSaldoFound = true;
            }
        } else {
            consolidatedItems.push(item);
        }
    });

    consolidatedItems.sort((a, b) => {
        const bookingDateA = a.type === 'transaction' ? parseGermanDate(a.bookingDate) : null;
        const bookingDateB = b.type === 'transaction' ? parseGermanDate(b.bookingDate) : null;

        if (bookingDateA && bookingDateB) {
            if (bookingDateA.getTime() !== bookingDateB.getTime()) {
                return bookingDateB.getTime() - bookingDateA.getTime();
            }
            return a.originalIndex - b.originalIndex;
        }

        return b.originalIndex - a.originalIndex;
    });

    return { bankName, iban, items: consolidatedItems, dateRange };
}
