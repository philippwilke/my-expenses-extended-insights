/**
 * Turns a PDF page's text items into lines.
 *
 * A PDF reader hands back one item per run of glyphs and breaks a run at every space, marking
 * the end of a visual line with `hasEOL`. Joining the items with a newline - which is what this
 * tool did before - therefore puts a line break between every two words, and no parser written
 * against a statement's line structure can read the result. The line break belongs only where
 * the reader says the line ended.
 */
export function textFromItems(items) {
    return items.map((item) => `${item.str}${item.hasEOL ? '\n' : ''}`).join('')
}
