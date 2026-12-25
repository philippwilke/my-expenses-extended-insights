import { AppStore } from '../store/AppStore.js';
import { BreakdownService } from '../services/BreakdownService.js';
import { CurrencyService } from '../services/CurrencyService.js';
import { I18nService } from '../services/I18nService.js';
import { escapeHtml } from '../../../assets/js/dom.js';
import { palette } from './palette.js';

// Five parts plus the leftover keeps the segmented bar at the six it stays readable at.
const FLOW_SEGMENTS = 5;
const LABEL_FITS_AT_SHARE = 0.08;

export class CashflowView {
    static state = { side: 'expense', mode: 'bars', path: [] };

    static init() {
        this.bindEvents();
        AppStore.subscribe(state => {
            if (state.transactions.length > 0 && state.ui.currentView === 'cashflow') this.render(state);
        });
    }

    static bindEvents() {
        document.querySelectorAll('[data-side]').forEach(button => {
            button.addEventListener('click', () => {
                this.state.side = button.dataset.side;
                this.state.path = [];
                this.render(AppStore.state);
            });
        });

        document.querySelectorAll('[data-mode]').forEach(button => {
            button.addEventListener('click', () => {
                this.state.mode = button.dataset.mode;
                this.render(AppStore.state);
            });
        });

        document.getElementById('cf-breakdown')?.addEventListener('click', (e) => {
            const row = e.target.closest('[data-drill]');
            if (!row) return;
            this.state.path = JSON.parse(row.dataset.drill);
            this.render(AppStore.state);
        });

        document.getElementById('cf-breadcrumb')?.addEventListener('click', (e) => {
            const crumb = e.target.closest('[data-depth]');
            if (!crumb) return;
            this.state.path = this.state.path.slice(0, Number(crumb.dataset.depth));
            this.render(AppStore.state);
        });
    }

    static render(state) {
        if (!document.getElementById('cf-breakdown')) return;

        const { currency } = CurrencyService.parseSelection(state.ui.currencySelect);
        const money = amount => I18nService.formatCurrency(amount, currency);
        const transactions = state.fullyFilteredTransactions;

        this.renderKpis(transactions, state, money);
        this.renderFlow(transactions, money);
        this.syncToggles();
        this.renderBreadcrumb();
        this.renderBreakdown(transactions, money);
    }

    static renderKpis(transactions, state, money) {
        const { income, expense, net } = BreakdownService.totals(transactions);
        const rate = income > 0 ? net / income : 0;

        setText('cf-income', money(income));
        setText('cf-expense', money(expense));
        setText('cf-net', money(net));
        setText('cf-rate', income > 0 ? formatPercent(rate) : '–');
        setText('cf-rate-note', income > 0 ? I18nService.format('savingsRateNote', { net: money(net) }) : '');

        const previous = BreakdownService.totals(previousPeriod(state));
        this.renderDelta('cf-income-delta', income, previous.income, money, 'more-is-good');
        this.renderDelta('cf-expense-delta', expense, previous.expense, money, 'less-is-good');
        this.renderDelta('cf-net-delta', net, previous.net, money, 'more-is-good');
    }

    static renderDelta(id, current, previous, money, polarity) {
        const el = document.getElementById(id);
        if (!el) return;

        if (!previous) {
            el.textContent = '';
            el.removeAttribute('data-direction');
            return;
        }

        const change = current - previous;
        const better = polarity === 'more-is-good' ? change > 0 : change < 0;
        el.dataset.direction = change === 0 ? 'flat' : (better ? 'up' : 'down');
        el.textContent = `${change > 0 ? '+' : '−'}${money(Math.abs(change))} ${I18nService.get('vsPrevious')}`;
    }

    /** One whole split into its parts: expense categories plus what is left over. */
    static renderFlow(transactions, money) {
        const container = document.getElementById('cf-flow');
        if (!container) return;

        const { income, expense, net } = BreakdownService.totals(transactions);
        if (income <= 0 && expense <= 0) {
            container.innerHTML = `<p class="empty-note">${escapeHtml(I18nService.get('noExpenseData'))}</p>`;
            return;
        }

        const categories = BreakdownService.fold(
            BreakdownService.childrenOf(transactions, { type: 'expense' }),
            FLOW_SEGMENTS,
            I18nService.get('otherCategories')
        );

        const parts = categories.map((item, i) => ({
            label: labelOf(item),
            amount: item.total,
            color: palette.series(i)
        }));

        if (net > 0) {
            parts.push({ label: I18nService.get('netTitle'), amount: net, color: palette.good() });
        }

        const total = parts.reduce((sum, p) => sum + p.amount, 0) || 1;

        container.innerHTML = `
            <div class="flow-strip" role="img" aria-label="${escapeHtml(parts.map(p => `${p.label}: ${money(p.amount)}`).join(', '))}">
                ${parts.map(p => {
                    const share = p.amount / total;
                    const text = share >= LABEL_FITS_AT_SHARE ? formatPercent(share) : '';
                    return `<div class="flow-segment" style="flex: ${p.amount} 1 0; background: ${p.color}">${text}</div>`;
                }).join('')}
            </div>
            <div class="flow-legend">
                ${parts.map(p => `
                    <span class="flow-legend-item">
                        <span class="legend-swatch" style="background: ${p.color}"></span>
                        ${escapeHtml(p.label)} · ${escapeHtml(money(p.amount))}
                    </span>
                `).join('')}
            </div>
        `;
    }

    static syncToggles() {
        document.querySelectorAll('[data-side]').forEach(b =>
            b.setAttribute('aria-pressed', String(b.dataset.side === this.state.side)));
        document.querySelectorAll('[data-mode]').forEach(b =>
            b.setAttribute('aria-pressed', String(b.dataset.mode === this.state.mode)));
    }

    static renderBreadcrumb() {
        const nav = document.getElementById('cf-breadcrumb');
        if (!nav) return;

        const root = I18nService.get(this.state.side === 'income' ? 'allIncome' : 'allExpenses');
        const crumbs = [
            this.state.path.length === 0
                ? `<span aria-current="page">${escapeHtml(root)}</span>`
                : `<button type="button" data-depth="0">${escapeHtml(root)}</button>`,
            ...this.state.path.map((level, i) => {
                const isLast = i === this.state.path.length - 1;
                const label = escapeHtml(level || I18nService.get('withoutSubcategory'));
                return `<span aria-hidden="true">›</span>` + (isLast
                    ? `<span aria-current="page">${label}</span>`
                    : `<button type="button" data-depth="${i + 1}">${label}</button>`);
            })
        ];
        nav.innerHTML = crumbs.join('');
    }

    static renderBreakdown(transactions, money) {
        const list = document.getElementById('cf-breakdown');
        const tableWrap = document.getElementById('cf-table-wrap');
        const hint = document.getElementById('cf-hint');
        if (!list || !tableWrap) return;

        const items = BreakdownService.childrenOf(transactions, {
            path: this.state.path,
            type: this.state.side
        });

        const showTable = this.state.mode === 'table';
        list.hidden = showTable;
        tableWrap.hidden = !showTable;
        if (hint) hint.hidden = showTable || !items.some(i => i.hasChildren);

        if (items.length === 0) {
            const note = `<p class="empty-note">${escapeHtml(I18nService.get('noDataForSelection'))}</p>`;
            list.innerHTML = note;
            tableWrap.innerHTML = note;
            return;
        }

        const largest = items[0].total || 1;
        list.innerHTML = items.map((item, rank) => this.renderRow(item, rank, items.length, largest, money)).join('');
        tableWrap.innerHTML = this.renderTable(items, money);
    }

    static renderRow(item, rank, count, largest, money) {
        const label = escapeHtml(labelOf(item));
        const drillable = item.hasChildren;
        const tag = drillable ? 'button' : 'div';
        const attrs = drillable
            ? ` type="button" data-drill='${escapeHtml(JSON.stringify(item.path))}'`
            : '';

        return `
            <${tag} class="meter-row"${attrs}>
                <span class="meter-name">
                    <span>${label}</span>
                    ${drillable ? '<span class="meter-drill" aria-hidden="true">›</span>' : ''}
                </span>
                <span class="meter-track">
                    <span class="meter-fill" style="width: ${(item.total / largest) * 100}%; background: ${palette.ranked(rank, count)}"></span>
                </span>
                <span class="meter-figures">
                    <span>${escapeHtml(money(item.total))}</span>
                    <span class="meter-share">${formatPercent(item.share)}</span>
                </span>
            </${tag}>
        `;
    }

    static renderTable(items, money) {
        return `
            <table class="data-table">
                <thead>
                    <tr>
                        <th scope="col">${escapeHtml(I18nService.get('category'))}</th>
                        <th scope="col" class="numeric">${escapeHtml(I18nService.get('amount'))}</th>
                        <th scope="col" class="numeric">${escapeHtml(I18nService.get('shareLabel'))}</th>
                        <th scope="col" class="numeric">${escapeHtml(I18nService.get('countLabel'))}</th>
                    </tr>
                </thead>
                <tbody>
                    ${items.map(item => `
                        <tr>
                            <td>${escapeHtml(labelOf(item))}</td>
                            <td class="numeric">${escapeHtml(money(item.total))}</td>
                            <td class="numeric">${formatPercent(item.share)}</td>
                            <td class="numeric">${item.count}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    }
}

function labelOf(item) {
    if (BreakdownService.isOther(item)) return item.label;
    return item.key || I18nService.get('withoutSubcategory');
}

function formatPercent(share) {
    return new Intl.NumberFormat(I18nService.locale(), {
        style: 'percent',
        maximumFractionDigits: 1
    }).format(share);
}

function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
}

/** The same span of time immediately before the selected one, for the deltas. */
function previousPeriod(state) {
    const { year, month } = state.filters;
    if (year === 'all') return [];

    const currentYear = Number(year);
    return state.categoryFilteredTransactions.filter(t => {
        const date = new Date(t.date);
        if (month === 'all') return date.getFullYear() === currentYear - 1;

        const target = new Date(currentYear, Number(month) - 2, 1);
        return date.getFullYear() === target.getFullYear() && date.getMonth() === target.getMonth();
    });
}
