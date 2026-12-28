import { parseTriodosStatement } from './triodos.js'
import { parsePayPayStatement } from './paypay.js'
import { parseHanseaticBankStatement } from './hanseatic.js'

/** Thrown when the text is readable but belongs to no bank this tool knows. */
export class UnsupportedFormatError extends Error {
    constructor(translationKey) {
        super(translationKey)
        this.name = 'UnsupportedFormatError'
        this.translationKey = translationKey
    }
}

/**
 * A PDF reader hands back one text item per run of glyphs, so a bank's name arrives split -
 * "Triodos", then a space, then "Bank" - and how it is split depends on which program wrote the
 * PDF. Marks are therefore looked for in a copy with its whitespace collapsed, while the
 * parsers still receive the text exactly as it was extracted, since they read its line
 * structure.
 */
const flatten = (text) => text.replace(/\s+/g, ' ')

/**
 * Picks the parser from what the statement says about itself, rather than from the file name:
 * exports are renamed, their contents are not.
 */
export function parseStatementText(text, { isPdf }) {
    const marks = flatten(text)

    if (isPdf) {
        if (marks.includes('Triodos Bank')) {
            return parseTriodosStatement(text, marks.includes('Tagesgeld') ? 'Tagesgeld' : 'Girokonto')
        }
        if (marks.includes('Hanseatic Bank')) {
            return parseHanseaticBankStatement(text)
        }
        throw new UnsupportedFormatError('errorUnsupportedPDF')
    }

    if (marks.includes('Date & Time,Amount Outgoing (Yen)')) {
        return parsePayPayStatement(text)
    }
    throw new UnsupportedFormatError('errorUnsupportedCSV')
}

export const countTransactions = (parsed) =>
    (parsed?.items ?? []).filter((item) => item.type === 'transaction').length
