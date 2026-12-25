import { formatToGermanDate, parseGermanDate } from '../format.js';

export function parseTriodosStatement(text, accountType) {
    const bankName = `Triodos Bank (${accountType})`;
    const ibanMatch = text.match(/IBAN:\s*(DE\d{2}\s\d{4}\s\d{4}\s\d{4}\s\d{4}\s\d{2})/);
    const iban = ibanMatch ? ibanMatch[1].replace(/\s/g, '') : 'N/A';

    const yearMatch = text.match(/alter Kontostand vom \d{2}\.\d{2}\.(\d{4})/);
    const year = yearMatch ? yearMatch[1] : new Date().getFullYear().toString();

    let allItems = [];
    let transactionDates = [];

    const balanceRegex = /(alter Kontostand vom .*?|neuer Kontostand vom .*?)\s+([\d.]*,\d{2})\s*([SHΗ])/g;
    let balanceMatch;
    while ((balanceMatch = balanceRegex.exec(text))) {
        allItems.push({
            type: 'balance',
            description: balanceMatch[1].trim().replace(" Η", " H"),
            amount: parseFloat(balanceMatch[2].trim().replace(/\./g, '').replace(',', '.')),
            currency: 'EUR',
            originalIndex: balanceMatch.index
        });
    }

    const transactionSectionMatch = text.match(/alter Kontostand vom[\s\S]*neuer Kontostand vom/);
    if (transactionSectionMatch) {
        const transactionText = transactionSectionMatch[0];
        const transactionRegex = /(\d{2}\.\d{2}\.)\s+(\d{2}\.\d{2}\.)\s+([\s\S]*?)\s+([\d.]*,\d{2})\s+([SHΗ])/g;
        let txMatch;
        while ((txMatch = transactionRegex.exec(transactionText))) {
            const valueDate = `${txMatch[1]}${year}`;
            const bookingDate = `${txMatch[2]}${year}`;
            const description = txMatch[3].replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
            const amountRaw = parseFloat(txMatch[4].replace(/\./g, '').replace(',', '.'));
            const type = txMatch[5];
            const amount = (type === 'S') ? -amountRaw : amountRaw;

            transactionDates.push(parseGermanDate(bookingDate));

            allItems.push({
                type: 'transaction',
                bookingDate: bookingDate,
                transactionDate: valueDate,
                description: description,
                amount: amount,
                currency: 'EUR',
                extraInfo: '',
                originalIndex: txMatch.index
            });
        }
    }

    allItems.sort((a, b) => a.originalIndex - b.originalIndex);

    let dateRange = null;
    if(transactionDates.length > 0){
        const minDate = new Date(Math.min(...transactionDates));
        const maxDate = new Date(Math.max(...transactionDates));
        dateRange = {
            from: formatToGermanDate(minDate),
            to: formatToGermanDate(maxDate)
        }
    }

    return { bankName, iban, items: allItems, dateRange };
}
