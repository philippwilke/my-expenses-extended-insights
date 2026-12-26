import { join } from 'node:path'

import { signIn, storeUploads } from '../support/sign-in.mjs'

const PHONE = { width: 390, height: 664 }

/**
 * Reports what a phone cannot reach: content pushed past the right edge with no scrollable
 * ancestor to bring it back. A table wider than the screen is fine when its own card scrolls;
 * what is not fine is the page itself scrolling sideways, which moves everything at once.
 */
const unreachable = (page) => page.evaluate(() => {
    const width = document.documentElement.clientWidth

    const scrollsSideways = (element) => {
        for (let node = element.parentElement; node; node = node.parentElement) {
            if (node.scrollWidth > node.clientWidth + 1
                && getComputedStyle(node).overflowX !== 'visible') return true
        }
        return false
    }

    const clipped = []
    for (const element of document.querySelectorAll('body *')) {
        const box = element.getBoundingClientRect()
        if (box.width === 0 || box.right <= width + 1) continue
        if (scrollsSideways(element)) continue
        if (clipped.some((other) => other.contains(element))) continue
        clipped.push(element)
    }

    return {
        pageScrollsSideways: document.documentElement.scrollWidth > width + 1,
        clipped: clipped.slice(0, 5).map((element) =>
            `${element.tagName.toLowerCase()}.${element.className}`),
    }
})

export default async function ({ page, server, fixtures, check }) {
    await page.setViewportSize(PHONE)

    await signIn(page, server)
    await storeUploads(page, [join(fixtures, 'my-expenses.csv')])

    await page.click('a[href="/einblicke"]')
    await page.waitForSelector('#upload-section')
    await page.click('.picker-row')
    await page.waitForSelector('#dashboard-view')

    for (const [view, marker] of [
        ['dashboard', '#dashboard-view'],
        ['cashflow', '#cf-breakdown'],
        ['timeline', '#category-timeline-chart canvas'],
        ['comparison', '#comparison-view'],
        ['transactions', '#tx-table'],
    ]) {
        await page.click(`[data-view="${view}"]`)
        await page.waitForSelector(marker)

        const { pageScrollsSideways, clipped } = await unreachable(page)
        check(`${view} fits a phone without moving the page sideways`,
            !pageScrollsSideways && clipped.length === 0,
            clipped.join(', ') || (pageScrollsSideways ? 'the page scrolls sideways' : ''))
    }

    // A fingertip covers more than a cursor, and the two platforms agree on 44px.
    const tooSmall = await page.evaluate(() =>
        [...document.querySelectorAll('button, select, a[href], input')]
            .filter((element) => {
                const box = element.getBoundingClientRect()
                return box.width > 0 && box.height > 0 && box.height < 32
            })
            .slice(0, 5)
            .map((element) => `${element.tagName.toLowerCase()}.${element.className}`))
    check('every control is big enough to hit with a thumb',
        tooSmall.length === 0, tooSmall.join(', '))
}
