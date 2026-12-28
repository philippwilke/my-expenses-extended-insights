import { signIn } from '../support/sign-in.mjs'

/**
 * The header's language switch used to leave four pages in German, because setup, sign-in,
 * the files page and the account page carried their text in the markup. This drives a
 * language change on each of them and reads back what the page actually renders.
 *
 * Setup and sign-in show no header, so there is nothing to click there: their language comes
 * from the stored preference, which is seeded the way the browser would have left it.
 */
const withLanguage = (page, language) =>
    page.addInitScript((value) => localStorage.setItem('language', value), language)

/** Waits until the element carries the expected text, then answers whether it did. */
async function settlesOn(page, selector, expected) {
    await page.waitForFunction(
        ([css, text]) => document.querySelector(css)?.textContent?.trim() === text,
        [selector, expected],
        { timeout: 5_000 },
    ).catch(() => {})
    return (await page.locator(selector).innerText()).trim()
}

export default async function ({ page, server, check }) {
    // --- Setup: before an account exists, and before any header ----------
    await withLanguage(page, 'en')
    await page.goto(`${server.base}/`, { waitUntil: 'networkidle' })
    const setupEnglish = await settlesOn(page, 'h1', 'Set the account up')
    check('the setup page follows the language', setupEnglish === 'Set the account up', setupEnglish)

    await withLanguage(page, 'ja')
    await page.goto(`${server.base}/setup`, { waitUntil: 'networkidle' })
    const setupJapanese = await settlesOn(page, 'h1', 'アカウントを設定')
    check('and reaches Japanese too, not only English',
        setupJapanese === 'アカウントを設定', setupJapanese)

    // --- Files: the page the header's switch sits on ---------------------
    await withLanguage(page, 'de')
    await signIn(page, server)

    const filesGerman = await settlesOn(page, 'h1', 'My Expenses – Erweiterte Einblicke')
    await page.selectOption('#lang-select', 'en')
    const filesEnglish = await settlesOn(page, 'h1', 'My Expenses – Extended Insight')
    check('switching the language rewrites the files page',
        filesGerman !== filesEnglish && filesEnglish === 'My Expenses – Extended Insight',
        `${filesGerman} -> ${filesEnglish}`)

    const emptyNote = (await page.locator('.empty-note').innerText()).trim()
    check('down to the note that nothing is stored yet',
        emptyNote.startsWith('No file stored yet'), emptyNote)

    // --- Account: the page with the most text of the four ----------------
    await page.click('a[href="/account"]')
    const accountEnglish = await settlesOn(page, 'h1', 'Account')
    check('the account page follows along', accountEnglish === 'Account', accountEnglish)

    const passwordHeading = await settlesOn(page, '#password-title', 'Change the password')
    check('including the sections below the heading',
        passwordHeading === 'Change the password', passwordHeading)

    await page.selectOption('#lang-select', 'ja')
    const accountJapanese = await settlesOn(page, '#password-title', 'パスワードを変更')
    check('and changes again on the next switch',
        accountJapanese === 'パスワードを変更', accountJapanese)

    // --- Sign-in: reached without a header, in the chosen language -------
    await page.selectOption('#lang-select', 'en')
    await settlesOn(page, 'h1', 'Account')
    // Signing out routes rather than reloads, but a seeded preference holds either way.
    await withLanguage(page, 'en')
    await page.click('#sign-out')
    await page.waitForURL('**/sign-in')

    const signInEnglish = await settlesOn(page, 'h1', 'Sign in')
    check('the sign-in page keeps the language chosen before signing out',
        signInEnglish === 'Sign in', signInEnglish)
}
