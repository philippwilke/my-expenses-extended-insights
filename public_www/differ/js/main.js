import { createTranslator, localeOf } from '../../assets/js/i18n.js';
import { Preferences, initTheme } from '../../assets/js/preferences.js';
import { escapeHtml } from '../../assets/js/dom.js';
import { TRANSLATIONS } from './translations.js';
import { TransactionProcessor } from './TransactionProcessor.js';
import { byDateDescending, matchTransactions, sumDelta } from './diff.js';

const BALANCE_TOLERANCE_YEN = 10;

const state = { diffResults: [], balances: null, savings: null };

const i18n = createTranslator(TRANSLATIONS, {
    onChange: (lang) => {
        Preferences.saveLanguage(lang);
        document.getElementById('lang-select').value = lang;
        renderDiff();
    }
});

const t = (key) => i18n.get(key);


const yen = (amount) => `${amount.toLocaleString(localeOf(i18n.lang))} ¥`;

function showRunError(messageKey) {
    const el = document.getElementById('run-error');
    el.textContent = messageKey ? t(messageKey) : '';
    el.classList.toggle('hidden', !messageKey);
}

    function calculateDiff(appItems, stmtItems) {
    const monthlySavings = {};
    let totalPointsSaved = 0;

    stmtItems.forEach(s => {
        if (s.pointsSaved <= 0) return;
        totalPointsSaved += s.pointsSaved;
        monthlySavings[s.monthKey] = (monthlySavings[s.monthKey] || 0) + s.pointsSaved;
    });

    state.balances = {
        app: sumDelta(appItems),
        realCash: sumDelta(stmtItems),
        points: totalPointsSaved
    };
    state.savings = monthlySavings;
    state.diffResults = matchTransactions(appItems, stmtItems).sort(byDateDescending);

    renderDiff();
}

function renderDiff() {
    if (!state.balances) return;
    renderBalances(state.balances);
    renderSavings(state.savings);
    renderResults();
}



    function renderBalances({ app, realCash, points }) {
    const effectiveRealBalance = realCash + points;

    document.getElementById('app-total-balance').textContent = yen(app);
    document.getElementById('real-total-balance').textContent = yen(realCash);
    document.getElementById('total-points-sum').textContent = `+${yen(points)}`;

    const deltaEl = document.getElementById('balance-delta');
    deltaEl.textContent = yen(effectiveRealBalance);

    const isBalanced = Math.abs(effectiveRealBalance - app) < BALANCE_TOLERANCE_YEN;
    deltaEl.className = isBalanced
        ? 'text-lg font-black text-green-500'
        : 'text-lg font-black text-indigo-600 dark:text-indigo-400';
}

function renderSavings(savings) {
    const container = document.getElementById('savings-list');
    const sortedKeys = Object.keys(savings)
        .sort((a, b) => b.split('.').reverse().join('').localeCompare(a.split('.').reverse().join('')));

    if (sortedKeys.length === 0) {
        container.innerHTML = `<p class="opacity-50 italic" data-i18n-key="noData">${escapeHtml(t('noData'))}</p>`;
        return;
    }

    container.innerHTML = sortedKeys.map(key => `
        <div class="flex justify-between border-b border-green-200/30 dark:border-green-800/30 py-1">
            <span>${escapeHtml(key)}</span>
            <span class="font-bold text-green-600 dark:text-green-400">+${escapeHtml(yen(savings[key]))}</span>
        </div>
    `).join('');
}

function renderResults() {
    const container = document.getElementById('results');
    const counts = { mismatch: 0, missing: 0, extra: 0 };

    container.innerHTML = state.diffResults.map(res => {
        if (res.type === 'MISMATCH') counts.mismatch++;
        if (res.type === 'MISSING') counts.missing++;
        if (res.type === 'EXTRA') counts.extra++;
        return renderCard(res);
    }).join('');

    document.getElementById('count-mismatch').textContent = counts.mismatch;
    document.getElementById('count-missing').textContent = counts.missing;
    document.getElementById('count-extra').textContent = counts.extra;
}

function renderCard(res) {
    const item = res.app || res.stmt;
    const sign = item.isIncome ? '+' : '-';
    const amount = `${sign}${escapeHtml(yen(item.amount))}`;
    const shell = (statusClass, body) =>
        `<div class="diff-row ${statusClass} p-5 rounded-2xl border shadow-md flex justify-between items-center cursor-pointer bg-white dark:bg-slate-800">${body}</div>`;

    if (res.type === 'MATCH') {
        return shell('status-match', `
            <div>
                <p class="text-[10px] font-mono opacity-50">${escapeHtml(item.date)}</p>
                <p class="font-bold">${escapeHtml(item.payee)}</p>
            </div>
            <div class="font-bold">${amount}</div>
        `);
    }

    if (res.type === 'MISMATCH') {
        return shell('status-mismatch', `
            <div>
                <p class="text-[10px] text-orange-600 font-black">${escapeHtml(res.app.date)}</p>
                <p class="font-bold">${escapeHtml(res.app.payee)}</p>
            </div>
            <div class="text-right">
                <p class="text-orange-600 font-black">${amount}</p>
                <p class="text-[10px] opacity-60">${escapeHtml(t('realAmount'))}: ${escapeHtml(yen(res.stmt.amount))}</p>
            </div>
        `);
    }

    const isExtra = res.type === 'EXTRA';
    return shell(isExtra ? 'status-extra' : 'status-missing', `
        <div>
            <p class="text-[10px] font-black">${escapeHtml(item.date)}</p>
            <p class="font-bold">${escapeHtml(item.payee)}</p>
            <p class="text-xs opacity-60">${escapeHtml(t(isExtra ? 'onlyInApp' : 'missingInApp'))}</p>
        </div>
        <div class="font-black">${amount}</div>
    `);
}

function scrollToNext(selector) {
    const target = document.querySelector(`${selector}:not(.resolved)`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function runDiff() {
    const appFile = document.getElementById('app-file').files[0];
    const stmtFiles = document.getElementById('statement-files').files;

    if (!appFile || stmtFiles.length === 0) {
        showRunError('missingFiles');
        return;
    }
    showRunError(null);

    try {
        const appItems = TransactionProcessor.normalizeApp(
            TransactionProcessor.parseCSV(await appFile.text())
        );

        // Statements can overlap, so identical bookings are deduplicated.
        const stmtMap = new Map();
        for (const file of stmtFiles) {
            TransactionProcessor
                .normalizeStatement(TransactionProcessor.parseCSV(await file.text()))
                .forEach(item => stmtMap.set(`${item.id}|${item.amount}|${item.isIncome}`, item));
        }

        if (appItems.length === 0 && stmtMap.size === 0) {
            showRunError('noTransactions');
            return;
        }

        calculateDiff(appItems, [...stmtMap.values()]);
    } catch (error) {
        console.error('Diff failed:', error);
        showRunError('readError');
    }
}

document.getElementById('lang-select').addEventListener('change', (e) => i18n.setLanguage(e.target.value));
document.getElementById('run-btn').addEventListener('click', runDiff);

document.getElementById('results').addEventListener('click', (e) => {
    e.target.closest('.diff-row')?.classList.toggle('resolved');
});

document.querySelectorAll('[data-scroll-to]').forEach(btn => {
    btn.addEventListener('click', () => scrollToNext(btn.dataset.scrollTo));
});

initTheme();
i18n.setLanguage(Preferences.language());
