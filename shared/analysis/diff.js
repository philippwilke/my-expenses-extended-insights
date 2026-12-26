/**
 * Pairs app bookings with statement rows: an exact match first, then a
 * same-day booking from the same payee whose amount differs, which is almost
 * always the same booking typed in wrongly.
 */

export function matchTransactions(appItems, stmtItems) {
    const results = [];
    const usedStmtIndices = new Set();

    appItems.forEach(app => {
        const exactIdx = stmtItems.findIndex((s, i) =>
            !usedStmtIndices.has(i) && s.date === app.date && s.amount === app.amount && s.isIncome === app.isIncome
        );

        if (exactIdx !== -1) {
            usedStmtIndices.add(exactIdx);
            results.push({ type: 'MATCH', app, stmt: stmtItems[exactIdx] });
            return;
        }

        // Same day and direction but a different amount: most likely the
        // same booking typed into the app with the wrong figure.
        const payeeIdx = stmtItems.findIndex((s, i) =>
            !usedStmtIndices.has(i) && s.date === app.date && s.isIncome === app.isIncome && payeeMatches(app.payee, s.payee)
        );

        if (payeeIdx !== -1) {
            usedStmtIndices.add(payeeIdx);
            results.push({ type: 'MISMATCH', app, stmt: stmtItems[payeeIdx] });
            return;
        }

        results.push({ type: 'EXTRA', app });
    });

    stmtItems.forEach((s, i) => {
        if (!usedStmtIndices.has(i)) results.push({ type: 'MISSING', stmt: s });
    });

    return results;
}

export function payeeMatches(appPayee, stmtPayee) {
    const needle = String(appPayee ?? '').toLowerCase().split(' ')[0];
    if (!needle) return false;
    return String(stmtPayee ?? '').toLowerCase().includes(needle);
}

export const sumDelta = (items) =>
    items.reduce((total, item) => total + (item.isIncome ? item.amount : -item.amount), 0);

export function byDateDescending(a, b) {
    const key = (res) => ((res.app || res.stmt).date || '').split('.').reverse().join('');
    return key(b).localeCompare(key(a));
}
