/**
 * Stored exports: the files page and the picker that other pages embed. Kept apart from the
 * account pack because the picker travels with the analysis pages, which have no business
 * carrying passwords and recovery codes along.
 *
 * @type {import("../i18n").TranslationPack}
 */
export const FILES_TRANSLATIONS = {
    de: {
        pageTitle: "My Expenses – Erweiterte Einblicke",
        storedExports: "Gespeicherte Exporte",
        chooseCsv: "CSV auswählen",
        orDropHere: "oder hierher ziehen",
        saving: "Wird gespeichert …",
        saveFailed: "Die Datei konnte nicht gespeichert werden.",
        noFilesStored: "Noch keine Datei gespeichert. Danach stehen die Zahlen bereit, auch ohne den Export zur Hand zu haben.",
        fileColumn: "Datei",
        sourceColumn: "Quelle",
        rowsColumn: "Zeilen",
        periodColumn: "Zeitraum",
        sizeColumn: "Größe",
        actionsColumn: "Aktionen",
        deleteLabel: "Löschen",
        deleteConfirm: "„{label}“ endgültig löschen?",
        sourceMyExpenses: "My Expenses",
        sourcePaypay: "PayPay",
        sourceUnknown: "Unbekannt",
        rowCount: "{count} Zeilen",
        addAnotherCsv: "Weitere CSV hinzufügen"
    },
    en: {
        pageTitle: "My Expenses – Extended Insight",
        storedExports: "Stored exports",
        chooseCsv: "Choose a CSV",
        orDropHere: "or drop it here",
        saving: "Saving …",
        saveFailed: "The file could not be stored.",
        noFilesStored: "No file stored yet. Once one is, the figures are ready even without the export at hand.",
        fileColumn: "File",
        sourceColumn: "Source",
        rowsColumn: "Rows",
        periodColumn: "Period",
        sizeColumn: "Size",
        actionsColumn: "Actions",
        deleteLabel: "Delete",
        deleteConfirm: "Delete “{label}” for good?",
        sourceMyExpenses: "My Expenses",
        sourcePaypay: "PayPay",
        sourceUnknown: "Unknown",
        rowCount: "{count} rows",
        addAnotherCsv: "Add another CSV"
    },
    ja: {
        pageTitle: "My Expenses – 拡張分析",
        storedExports: "保存済みエクスポート",
        chooseCsv: "CSV を選択",
        orDropHere: "またはここにドラッグ",
        saving: "保存中 …",
        saveFailed: "ファイルを保存できませんでした。",
        noFilesStored: "ファイルがまだ保存されていません。保存すると、エクスポートが手元になくても数値を参照できます。",
        fileColumn: "ファイル",
        sourceColumn: "提供元",
        rowsColumn: "行数",
        periodColumn: "期間",
        sizeColumn: "サイズ",
        actionsColumn: "操作",
        deleteLabel: "削除",
        deleteConfirm: "「{label}」を完全に削除しますか？",
        sourceMyExpenses: "My Expenses",
        sourcePaypay: "PayPay",
        sourceUnknown: "不明",
        rowCount: "{count} 行",
        addAnotherCsv: "CSV を追加"
    }
};
