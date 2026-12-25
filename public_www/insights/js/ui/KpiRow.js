import { BreakdownService } from '../services/BreakdownService.js';
import { I18nService } from '../services/I18nService.js';
import { escapeHtml } from '../../../assets/js/dom.js';

/**
 * Income, expenses, balance and savings rate as stat tiles.
 *
 * A delta is coloured by whether the change is good for that measure, not by
 * its sign: spending less is an improvement even though the number fell.
 */
const TILES = [
    { key: 'income', label: 'incomeTitle', polarity: 'more-is-good' },
    { key: 'expense', label: 'expenseTitle', polarity: 'less-is-good' },
    { key: 'net', label: 'netTitle', polarity: 'more-is-good' }
];

export function renderKpiRow(container, { transactions, previous, money }) {
    if (!container) return;

    const totals = BreakdownService.totals(transactions);
    const before = BreakdownService.totals(previous);
    const rate = totals.income > 0 ? totals.net / totals.income : null;

    const tiles = TILES.map(tile => `
        <div class="card stat-tile">
            <span class="stat-label">${escapeHtml(I18nService.get(tile.label))}</span>
            <span class="stat-value">${escapeHtml(money(totals[tile.key]))}</span>
            ${deltaMarkup(totals[tile.key], before[tile.key], tile.polarity, money)}
        </div>
    `);

    tiles.push(`
        <div class="card stat-tile">
            <span class="stat-label">${escapeHtml(I18nService.get('savingsRate'))}</span>
            <span class="stat-value">${rate === null ? '–' : formatPercent(rate)}</span>
            <span class="card-note">${rate === null ? '' : escapeHtml(I18nService.format('savingsRateNote', { net: money(totals.net) }))}</span>
        </div>
    `);

    container.innerHTML = tiles.join('');
}

function deltaMarkup(current, previous, polarity, money) {
    if (!previous) return '<span class="stat-delta"></span>';

    const change = current - previous;
    const better = polarity === 'more-is-good' ? change > 0 : change < 0;
    const direction = change === 0 ? 'flat' : (better ? 'up' : 'down');
    const sign = change > 0 ? '+' : '−';

    return `<span class="stat-delta" data-direction="${direction}">${
        escapeHtml(`${sign}${money(Math.abs(change))} ${I18nService.get('vsPrevious')}`)
    }</span>`;
}

export function formatPercent(share) {
    return new Intl.NumberFormat(I18nService.locale(), {
        style: 'percent',
        maximumFractionDigits: 1
    }).format(share);
}
