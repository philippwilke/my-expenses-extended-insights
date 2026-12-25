import { createTranslator } from './i18n.js';
import { Preferences, initTheme } from './preferences.js';
import { escapeHtml } from './dom.js';

const translations = {
    de: {
        pageTitle: "Dashboard - My Expenses - Extended Insights",
        headerTitle: "Tool Dashboard",
        headerSubtitle: "Wählen Sie ein Werkzeug aus, um zu starten.",
        loadingError: "Fehler beim Laden der Tools. Bitte stellen Sie sicher, dass 'tools.json' existiert und korrekt formatiert ist.",
        noTools: "Keine Tools in der Konfiguration gefunden."
    },
    en: {
        pageTitle: "Dashboard - My Expenses - Extended Insights",
        headerTitle: "Tool Dashboard",
        headerSubtitle: "Select a tool to get started.",
        loadingError: "Error loading tools. Please ensure 'tools.json' exists and is correctly formatted.",
        noTools: "No tools found in the configuration."
    },
    ja: {
        pageTitle: "ダッシュボード - My Expenses - 詳細な洞察",
        headerTitle: "ツールダッシュボード",
        headerSubtitle: "ツールを選択して開始します。",
        loadingError: "ツールの読み込み中にエラーが発生しました。「tools.json」が存在し、正しくフォーマットされていることを確認してください。",
        noTools: "設定にツールが見つかりませんでした。"
    }
};

const langSwitcher = document.getElementById('lang-switcher');
const grid = document.getElementById('tool-grid');

const i18n = createTranslator(translations, {
    onChange: (lang) => {
        Preferences.saveLanguage(lang);
        langSwitcher.value = lang;
    }
});

function renderTools(tools) {
    if (!tools || tools.length === 0) {
        grid.innerHTML = `<p class="text-slate-500 col-span-full text-center">${escapeHtml(i18n.get('noTools'))}</p>`;
        return;
    }

    grid.innerHTML = tools.map(tool => `
        <a href="${escapeHtml(tool.path)}" class="tool-card bg-white dark:bg-slate-800 rounded-2xl shadow-md p-6 flex flex-col items-center justify-center gap-4 no-underline text-center">
            <div class="text-6xl">${escapeHtml(tool.emoji)}</div>
            <h2 class="text-xl font-bold text-slate-900 dark:text-white">${escapeHtml(tool.name)}</h2>
        </a>
    `).join('');
}

async function loadTools() {
    try {
        const response = await fetch('tools.json');
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        renderTools(await response.json());
    } catch (error) {
        console.error('Could not load tools.json:', error);
        grid.innerHTML = `<p class="text-red-500 col-span-full text-center">${escapeHtml(i18n.get('loadingError'))}</p>`;
    }
}

initTheme();
i18n.setLanguage(Preferences.language());
langSwitcher.addEventListener('change', (e) => i18n.setLanguage(e.target.value));

document.getElementById('copyright').textContent =
    `© ${Math.max(2025, new Date().getFullYear())} My Expenses - Extended Insights`;

loadTools();
