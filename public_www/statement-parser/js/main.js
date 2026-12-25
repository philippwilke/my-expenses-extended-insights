import * as pdfjsLib from 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.3.136/pdf.min.mjs';
import { createTranslator } from '../../assets/js/i18n.js';
import { Preferences, initTheme } from '../../assets/js/preferences.js';
import { escapeHtml } from '../../assets/js/dom.js';
import { translations } from './translations.js';
import { formatToInputDate, parseGermanDate } from './format.js';
import { parseTriodosStatement } from './parsers/triodos.js';
import { parsePayPayStatement } from './parsers/paypay.js';
import { parseHanseaticBankStatement } from './parsers/hanseatic.js';

const PDFJS_VERSION = '4.3.136';
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.worker.min.mjs`;

const langSwitcher = document.getElementById('lang-switcher');
const uploadSection = document.getElementById('upload-section');
const resultSection = document.getElementById('result-section');
const fileInput = document.getElementById('file-input');
const resetButton = document.getElementById('reset-button');
const uploadError = document.getElementById('upload-error');
const loadingOverlay = document.getElementById('loading-overlay');
const filterDateFrom = document.getElementById('filter-date-from');
const filterDateTo = document.getElementById('filter-date-to');

let allParsedItems = [];

    const i18n = createTranslator(translations, {
    onChange: (lang) => {
        Preferences.saveLanguage(lang);
        langSwitcher.value = lang;
        if (allParsedItems.length > 0) filterAndDisplay();
    }
});

const getTranslation = (key) => i18n.get(key);
const formatAmount = (amount, currency) => i18n.formatCurrency(amount, currency);

    class UnsupportedFormatError extends Error {
    constructor(translationKey) {
        super(translationKey);
        this.name = 'UnsupportedFormatError';
        this.translationKey = translationKey;
    }
}

function showError(messageKey) {
    uploadError.textContent = getTranslation(messageKey);
    uploadError.classList.remove('hidden');
}

function showLoading() {
    loadingOverlay.classList.remove('hidden');
    loadingOverlay.classList.add('flex');
}

function hideLoading() {
    loadingOverlay.classList.add('hidden');
    loadingOverlay.classList.remove('flex');
}

            function displayTransactions(items) {
    const list = document.getElementById('transaction-list');
    list.innerHTML = '';
    const fragment = document.createDocumentFragment();
    let lastDate = null;

    const sortedItems = [...items].sort((a,b) => {
        if (a.type === 'balance' || b.type === 'balance') return 0;
        const dateA = parseGermanDate(a.bookingDate);
        const dateB = parseGermanDate(b.bookingDate);
        if (dateA < dateB) return 1;
        if (dateA > dateB) return -1;
        return a.originalIndex - b.originalIndex;
    });


    sortedItems.forEach(item => {
        if (item.type === 'transaction') {
            const displayDate = item.transactionDate || item.bookingDate;
            if (displayDate !== lastDate) {
                const dateSeparator = document.createElement('div');
                dateSeparator.className = "text-sm font-semibold text-slate-500 dark:text-slate-400 pt-4 pb-1";
                dateSeparator.textContent = displayDate;
                fragment.appendChild(dateSeparator);
                lastDate = displayDate;
            }

            const txItem = document.createElement('div');
            txItem.className = 'transaction-item bg-white dark:bg-slate-800 p-4 rounded-lg shadow-sm flex justify-between items-center';
            txItem.onclick = () => txItem.classList.toggle('checked');

            const isExpense = item.amount < 0;
            const formattedAmount = item.amount > 0
                ? `+${formatAmount(item.amount, item.currency)}`
                : formatAmount(item.amount, item.currency);

            const bookingInfo = item.bookingDate !== item.transactionDate ? `<p class="text-xs text-slate-400 dark:text-slate-500">${escapeHtml(getTranslation('bookedOn'))} ${escapeHtml(item.bookingDate)}</p>` : '';
            const extraInfoHTML = item.extraInfo ? `<p class="text-xs text-slate-400 dark:text-slate-500">${escapeHtml(item.extraInfo)}</p>` : '';
            const description = escapeHtml(item.description);

            txItem.innerHTML = `
                <div class="flex-grow overflow-hidden pr-4">
                    <p class="description font-medium text-slate-800 dark:text-slate-200 truncate" title="${description}">${description}</p>
                    ${bookingInfo}
                    ${extraInfoHTML}
                </div>
                <div class="main-amount font-bold text-lg whitespace-nowrap ${isExpense ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}">
                    ${formattedAmount}
                </div>
            `;
            fragment.appendChild(txItem);
        } else if (item.type === 'balance') {
            const balanceItem = document.createElement('div');
            balanceItem.className = 'balance-item p-3 rounded-lg flex justify-between items-center border-t border-b border-slate-200 dark:border-slate-700 my-2';
            balanceItem.innerHTML = `
                <p class="font-semibold text-sm italic text-slate-600 dark:text-slate-400">${escapeHtml(item.descriptionKey ? getTranslation(item.descriptionKey) : item.description)}</p>
                <p class="font-bold text-sm italic text-slate-700 dark:text-slate-300">${formatAmount(item.amount, item.currency)}</p>
            `;
            fragment.appendChild(balanceItem);
        }
    });

    list.appendChild(fragment);
}

function filterAndDisplay() {
    const fromDateStr = filterDateFrom.value;
    const toDateStr = filterDateTo.value;

    const fromDate = fromDateStr ? new Date(fromDateStr) : null;
    if(fromDate) fromDate.setHours(0, 0, 0, 0);

    const toDate = toDateStr ? new Date(toDateStr) : null;
    if(toDate) toDate.setHours(23, 59, 59, 999);

    const filteredItems = allParsedItems.filter(item => {
        if (item.type === 'balance') return true;

        const itemDate = parseGermanDate(item.transactionDate || item.bookingDate);
        if (!itemDate) return true;

        const afterFrom = fromDate ? itemDate >= fromDate : true;
        const beforeTo = toDate ? itemDate <= toDate : true;

        return afterFrom && beforeTo;
    });

    displayTransactions(filteredItems);
}

function setupResults(data) {
    allParsedItems = data.items;
    document.getElementById('bank-name').textContent = data.bankName;
    document.getElementById('bank-iban').textContent = data.iban;
    const periodEl = document.getElementById('statement-period');

    if(data.dateRange) {
        periodEl.textContent = `${getTranslation('statementPeriod')} ${data.dateRange.from} - ${data.dateRange.to}`;
        filterDateFrom.value = formatToInputDate(parseGermanDate(data.dateRange.from));
        filterDateTo.value = formatToInputDate(parseGermanDate(data.dateRange.to));
    } else {
        periodEl.textContent = '';
        filterDateFrom.value = '';
        filterDateTo.value = '';
    }

    displayTransactions(allParsedItems);
    uploadSection.classList.add('hidden');
    resultSection.classList.remove('hidden');
}

async function handleFile(file) {
    if (!file) { return; }

    const lowerCaseName = file.name.toLowerCase();
    const isPdf = lowerCaseName.endsWith('.pdf');
    const isCsv = lowerCaseName.endsWith('.csv');

    if (!isPdf && !isCsv) {
        showError('errorFileType');
        return;
    }

    uploadError.classList.add('hidden');
    showLoading();

    try {
        let parsedData;
        if (isPdf) {
            const typedarray = new Uint8Array(await file.arrayBuffer());
            const pdf = await pdfjsLib.getDocument({ data: typedarray }).promise;
            let fullText = '';
            for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const textContent = await page.getTextContent();
                fullText += textContent.items.map(item => item.str).join('\n');
            }

            if (fullText.includes("Triodos Bank")) {
                if (fullText.includes("Tagesgeld")) {
                    parsedData = parseTriodosStatement(fullText, "Tagesgeld");
                } else {
                    parsedData = parseTriodosStatement(fullText, "Girokonto");
                }
            } else if (fullText.includes("Hanseatic Bank")) {
                parsedData = parseHanseaticBankStatement(fullText);
            } else {
                throw new UnsupportedFormatError('errorUnsupportedPDF');
            }
        } else {
            const text = await file.text();
            if (text.includes('Date & Time,Amount Outgoing (Yen)')) {
                parsedData = parsePayPayStatement(text);
            } else {
                throw new UnsupportedFormatError('errorUnsupportedCSV');
            }
        }

        if (!parsedData || parsedData.items.filter(i => i.type === 'transaction').length === 0) {
            showError('errorNoTransactions');
        } else {
            setupResults(parsedData);
        }
    } catch (error) {
        console.error('Error processing file:', error);
        showError(error instanceof UnsupportedFormatError ? error.translationKey : 'errorProcessPDF');
    } finally {
        hideLoading();
    }
}


function resetApp() {
    fileInput.value = '';
    allParsedItems = [];
    resultSection.classList.add('hidden');
    uploadSection.classList.remove('hidden');
    document.getElementById('transaction-list').innerHTML = '';
    uploadError.classList.add('hidden');
}

document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    i18n.setLanguage(Preferences.language());
    langSwitcher.addEventListener('change', (e) => i18n.setLanguage(e.target.value));
    fileInput.addEventListener('change', (e) => handleFile(e.target.files[0]));
    resetButton.addEventListener('click', resetApp);
    filterDateFrom.addEventListener('change', filterAndDisplay);
    filterDateTo.addEventListener('change', filterAndDisplay);


    const dropZone = document.getElementById('upload-section');
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('bg-indigo-50', 'dark:bg-indigo-900/20', 'border-indigo-400');
    });
    dropZone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        dropZone.classList.remove('bg-indigo-50', 'dark:bg-indigo-900/20', 'border-indigo-400');
    });
    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('bg-indigo-50', 'dark:bg-indigo-900/20', 'border-indigo-400');
        if (e.dataTransfer.files.length > 0) {
            fileInput.files = e.dataTransfer.files;
            handleFile(e.dataTransfer.files[0]);
        }
    });
});
