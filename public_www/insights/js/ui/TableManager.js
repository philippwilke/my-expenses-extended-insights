import { AppStore } from '../store/AppStore.js';
import { escapeHtml } from '../../../assets/js/dom.js';
import { CurrencyService } from '../services/CurrencyService.js';
import { I18nService } from '../services/I18nService.js';

export class TableManager {
    static init() {
        AppStore.subscribe(state => {
            if (state.transactions.length > 0) this.render(state);
        });

        document.getElementById('transaction-search')?.addEventListener('input', (e) => {
            this.render(AppStore.state, e.target.value.toLowerCase());
        });
    }

    static render(state, searchTerm = '') {
        const { currency } = CurrencyService.parseSelection(state.ui.currencySelect);
        const formatter = new Intl.NumberFormat(undefined, { style: 'currency', currency });

        const tbody = document.querySelector('#transactions-table-body');
        if (tbody) {
            let filtered = state.fullyFilteredTransactions;

            if (searchTerm) {
                filtered = filtered.filter(t =>
                    (t.description || '').toLowerCase().includes(searchTerm) ||
                    t.category.toLowerCase().includes(searchTerm)
                );
            }

            if (filtered.length === 0) {
                tbody.innerHTML = `<tr><td colspan="5" class="px-6 py-8 text-center text-sm text-slate-500 dark:text-slate-400">${escapeHtml(I18nService.get('noTransactionsForFilter'))}</td></tr>`;
                return;
            }

            tbody.innerHTML = filtered.map(t => `
                <tr class="border-b dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-sm">
                    <td class="px-6 py-4 text-slate-500 whitespace-nowrap">${I18nService.formatDate(t.date)}</td>
                    <td class="px-6 py-4 font-medium text-slate-900 dark:text-white whitespace-nowrap">${escapeHtml(t.category)}</td>
                    <td class="px-6 py-4 text-slate-600 dark:text-slate-400 truncate max-w-xs">${escapeHtml(t.description || '-')}</td>
                    <td class="px-6 py-4 text-right font-bold whitespace-nowrap ${t.type === 'income' ? 'text-green-600' : 'text-red-600'}">
                        ${t.type === 'income' ? '+' : '-'}${formatter.format(t.displayAmount)}
                    </td>
                    <td class="px-6 py-4 text-right text-xs text-slate-400 whitespace-nowrap">
                        ${(t.amount || 0).toFixed(2)} ${t.currency || ''}
                    </td>
                </tr>
            `).join('');
        }
    }
}
