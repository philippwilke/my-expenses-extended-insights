/*
 * Writes a one-page PDF whose content stream holds one Tj per line, so a PDF reader gives back
 * one text item per line - the shape a bank's statement has. Chromium's print-to-PDF emits a
 * text run per word instead, which is not what the parsers are written against.
 *
 *   node tests/fixtures/make-pdf.mjs triodos-statement.txt triodos-statement.pdf
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const [source, target] = process.argv.slice(2)

const escape = (line) => line.replace(/([\\()])/g, '\\$1')
const lines = readFileSync(join(HERE, source), 'utf8').split(/\r?\n/)

const stream = ['BT', '/F1 9 Tf', '12 TL', '40 800 Td',
    ...lines.map((line) => `(${escape(line)}) Tj T*`), 'ET'].join('\n')

const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] '
        + '/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>',
]

let pdf = '%PDF-1.4\n'
const offsets = []
objects.forEach((body, index) => {
    offsets.push(pdf.length)
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`
})

const xref = pdf.length
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
pdf += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`

writeFileSync(join(HERE, target), pdf, 'latin1')
console.log(`${target}: ${lines.length} lines, ${pdf.length} bytes`)
