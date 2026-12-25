import { AppStore } from '../store/AppStore.js';
import { escapeHtml } from '../../../assets/js/dom.js';
import { CurrencyService } from '../services/CurrencyService.js';
import { I18nService } from '../services/I18nService.js';

const COLUMN_COUNT = 5;

const COMPARATORS = {
    date: (a, b) => new Date(a.date) - new Date(b.date),
    category: (a, b) => a.category.localeCompare(b.category) || a.subcategory.localeCompare(b.subcategory),
    amount: (a, b) => a.displayAmount - b.displayAmount
};

export class TableManager {
    static sort = { column: 'date', direction: 'descending' };
    static searchTerm = '';

    static init() {
        AppStore.subscribe(state => {
            if (state.transactions.length > 0) this.render(state);
        });

        document.getElementById('transaction-search')?.addEventListener('input', (e) => {
            this.searchTerm = e.target.value.toLowerCase();
            this.render(AppStore.state);
        });

        document.querySelectorAll('.tx-sort').forEach(button => {
            button.addEventListener('click', () => {
                const column = button.dataset.sort;
                this.sort = this.sort.column === column
                    ? { column, direction: this.sort.direction === 'ascending' ? 'descending' : 'ascending' }
                    : { column, direction: column === 'date' ? 'descending' : 'ascending' };
                this.render(AppStore.state);
            });
        });
    }

    static render(state) {
        const tbody = document.getElementById('transactions-table-body');
        if (!tbody) return;

        const { currency } = CurrencyService.parseSelection(state.ui.currencySelect);
        const money = amount => I18nService.formatCurrency(amount, currency);
        const rows = this.sorted(this.matching(state.fullyFilteredTransactions));

        this.syncSortIndicators();
        setText('tx-count', I18nService.format('transactionCount', { count: rows.length }));

        if (rows.length === 0) {
            tbody.innerHTML = `<tr><td colspan="${COLUMN_COUNT}"><p class="empty-note">${escapeHtml(I18nService.get('noTransactionsForFilter'))}</p></td></tr>`;
            return;
        }

        tbody.innerHTML = rows.map(t => `
            <tr>
                <td>${escapeHtml(I18nService.formatDate(t.date))}</td>
                <td>
                    ${escapeHtml(t.category)}
                    ${t.subcategory ? `<div class="row-sub">${escapeHtml(t.subcategory)}</div>` : ''}
                </td>
                <td>${escapeHtml(t.description || '–')}</td>
                <td class="numeric ${t.type === 'income' ? 'amount-income' : 'amount-expense'}">
                    ${t.type === 'income' ? '+' : '−'}${escapeHtml(money(t.displayAmount))}
                    ${t.rateMissing ? `<abbr class="rate-missing" title="${escapeHtml(I18nService.get('rateMissingRow'))}">!</abbr>` : ''}
                </td>
                <td class="numeric row-sub">${escapeHtml(originalAmount(t))}</td>
            </tr>
        `).join('');
    }

    /** Matches the search against what the row actually shows. */
    static matching(transactions) {
        if (!this.searchTerm) return transactions;
        return transactions.filter(t =>
            (t.description || '').toLowerCase().includes(this.searchTerm) ||
            t.category.toLowerCase().includes(this.searchTerm) ||
            (t.subcategory || '').toLowerCase().includes(this.searchTerm));
    }

    static sorted(transactions) {
        const compare = COMPARATORS[this.sort.column] ?? COMPARATORS.date;
        const sign = this.sort.direction === 'ascending' ? 1 : -1;
        return [...transactions].sort((a, b) => compare(a, b) * sign);
    }

    static syncSortIndicators() {
        document.querySelectorAll('.tx-sort').forEach(button => {
            const header = button.closest('th');
            if (button.dataset.sort === this.sort.column) header.setAttribute('aria-sort', this.sort.direction);
            else header.removeAttribute('aria-sort');
        });
    }
}

/** The amount as booked, which differs from the displayed one after conversion. */
function originalAmount(transaction) {
    const amount = new Intl.NumberFormat(I18nService.locale(), { minimumFractionDigits: 2 })
        .format(transaction.amount ?? 0);
    return `${amount} ${transaction.currency ?? ''}`.trim();
}

function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
}
