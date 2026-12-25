import { AppStore } from '../store/AppStore.js';
import { CurrencyService } from '../services/CurrencyService.js';
import { I18nService } from '../services/I18nService.js';
import { PeriodService } from '../services/PeriodService.js';
import { escapeHtml } from '../../../assets/js/dom.js';
import { renderKpiRow } from './KpiRow.js';
import { palette } from './palette.js';

const MOVERS_SHOWN = 6;

/**
 * The at-a-glance view: how the selected period went, what changed most against
 * the period before it, and the per-category numbers. Where the money is
 * distributed, and how deep, is the cashflow view's job - this one does not
 * repeat it.
 */
export class DashboardView {
    static init() {
        AppStore.subscribe(state => {
            if (state.transactions.length > 0 && state.ui.currentView === 'dashboard') this.render(state);
        });
    }

    static render(state) {
        if (!document.getElementById('dash-kpis')) return;

        const { currency } = CurrencyService.parseSelection(state.ui.currencySelect);
        const money = amount => I18nService.formatCurrency(amount, currency);
        const current = state.fullyFilteredTransactions;
        const previous = PeriodService.previous(state.categoryFilteredTransactions, state.filters);

        renderKpiRow(document.getElementById('dash-kpis'), { transactions: current, previous, money });
        this.renderMovers(current, previous, state.filters, money);
        this.renderSummary(current, money);
    }

    /** Categories whose spending moved most against the previous period. */
    static renderMovers(current, previous, filters, money) {
        const container = document.getElementById('dash-movers');
        if (!container) return;

        if (!PeriodService.hasComparablePeriod(filters)) {
            container.innerHTML = `<p class="empty-note">${escapeHtml(I18nService.get('topMoversNeedsPeriod'))}</p>`;
            return;
        }

        const now = totalsByCategory(current);
        const before = totalsByCategory(previous);
        const movers = [...new Set([...now.keys(), ...before.keys()])]
            .map(category => ({
                category,
                change: (now.get(category) ?? 0) - (before.get(category) ?? 0)
            }))
            .filter(m => m.change !== 0)
            .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
            .slice(0, MOVERS_SHOWN);

        if (movers.length === 0) {
            container.innerHTML = `<p class="empty-note">${escapeHtml(I18nService.get('noChanges'))}</p>`;
            return;
        }

        const widest = Math.max(...movers.map(m => Math.abs(m.change)));
        container.innerHTML = `<div class="meter-list">${movers.map(mover => {
            const up = mover.change > 0;
            return `
                <div class="meter-row">
                    <span class="meter-name"><span>${escapeHtml(mover.category)}</span></span>
                    <span class="meter-track">
                        <span class="meter-fill" style="width: ${(Math.abs(mover.change) / widest) * 100}%; background: ${up ? palette.critical() : palette.good()}"></span>
                    </span>
                    <span class="meter-figures">
                        <span class="stat-delta" data-direction="${up ? 'down' : 'up'}">${escapeHtml(`${up ? '+' : '−'}${money(Math.abs(mover.change))}`)}</span>
                    </span>
                </div>
            `;
        }).join('')}</div>`;
    }

    static renderSummary(transactions, money) {
        const container = document.getElementById('dash-summary');
        if (!container) return;

        const rows = new Map();
        for (const t of transactions) {
            if (!rows.has(t.category)) rows.set(t.category, { income: 0, expense: 0 });
            const row = rows.get(t.category);
            if (t.type === 'income') row.income += t.displayAmount;
            else row.expense += t.displayAmount;
        }

        if (rows.size === 0) {
            container.innerHTML = `<p class="empty-note">${escapeHtml(I18nService.get('noCategoryData'))}</p>`;
            return;
        }

        const sorted = [...rows.entries()].sort((a, b) => b[1].expense - a[1].expense);
        container.innerHTML = `
            <table class="data-table">
                <thead>
                    <tr>
                        <th scope="col">${escapeHtml(I18nService.get('category'))}</th>
                        <th scope="col" class="numeric">${escapeHtml(I18nService.get('income'))}</th>
                        <th scope="col" class="numeric">${escapeHtml(I18nService.get('expenses'))}</th>
                        <th scope="col" class="numeric">${escapeHtml(I18nService.get('net'))}</th>
                    </tr>
                </thead>
                <tbody>
                    ${sorted.map(([category, { income, expense }]) => `
                        <tr>
                            <td>${escapeHtml(category)}</td>
                            <td class="numeric">${income > 0 ? escapeHtml(money(income)) : '–'}</td>
                            <td class="numeric">${expense > 0 ? escapeHtml(money(expense)) : '–'}</td>
                            <td class="numeric">${escapeHtml(money(income - expense))}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    }
}

function totalsByCategory(transactions) {
    const totals = new Map();
    for (const t of transactions) {
        if (t.type !== 'expense') continue;
        totals.set(t.category, (totals.get(t.category) ?? 0) + t.displayAmount);
    }
    return totals;
}
