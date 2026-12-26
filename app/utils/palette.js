const SERIES_SLOTS = 8;

/**
 * Chart colours are the same tokens the DOM uses, read back from
 * assets/css/tokens.css. Charts paint on canvas and cannot resolve CSS
 * variables themselves, so they ask here instead of carrying their own hex.
 *
 * The categorical slots are a validated set in fixed order and are never
 * cycled; past the eighth, callers fold the tail into "Other"
 * (BreakdownService.fold).
 */
let cache = null;

export function invalidatePaletteCache() {
    cache = null;
}

function tokens() {
    if (cache) return cache;

    const style = getComputedStyle(document.documentElement);
    const read = (name, fallback) => style.getPropertyValue(name).trim() || fallback;

    cache = {
        series: Array.from({ length: SERIES_SLOTS }, (_, i) => read(`--series-${i + 1}`, '#257de0')),
        other: read('--series-other', '#94a3b8'),
        sequential: Array.from({ length: 7 }, (_, i) => read(`--seq-${i + 1}`, '#257de0')),
        accent: read('--accent', '#257de0'),
        text: read('--text-primary', '#0f172a'),
        textSecondary: read('--text-secondary', '#64748b'),
        grid: read('--grid-line', '#e7e7e7'),
        axis: read('--axis-line', '#c2c2c2'),
        surface: read('--surface-card', '#ffffff'),
        good: read('--status-good', '#0aac23'),
        critical: read('--status-critical', '#dc3c3d')
    };
    return cache;
}

export const palette = {
    /** Categorical slot by index. Callers must not pass an index past the eighth. */
    series(index) {
        const slots = tokens().series;
        return slots[index] ?? tokens().other;
    },
    seriesCount: SERIES_SLOTS,
    other: () => tokens().other,
    accent: () => tokens().accent,
    good: () => tokens().good,
    critical: () => tokens().critical,

    /** One hue, light to dark, for ranked magnitude. `rank` 0 is the largest. */
    ranked(rank, count) {
        const ramp = tokens().sequential;
        if (count <= 1) return ramp[4];
        // Darkest for the largest value, never lighter than the ordinal floor.
        const steps = [6, 5, 4, 3, 2, 1];
        const position = Math.min(steps.length - 1, Math.round((rank / (count - 1)) * (steps.length - 1)));
        return ramp[steps[steps.length - 1 - position]] ?? ramp[4];
    },

    chrome: () => ({
        text: tokens().text,
        textSecondary: tokens().textSecondary,
        grid: tokens().grid,
        axis: tokens().axis,
        surface: tokens().surface
    })
};
