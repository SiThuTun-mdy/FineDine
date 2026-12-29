import { expect, type Page } from '@playwright/test'

export interface LayoutProblems {
    sidewaysScroll: number
    offScreen: string[]
    overlapping: string[]
    cutOff: string[]
    smallTargets: string[]
}

/** Looks for the things the plan forbids on the screen as it is now. */
export function layoutProblems(page: Page, minTarget: number): Promise<LayoutProblems> {
    return page.evaluate((min) => {
        const width = window.innerWidth
        const label = (e: Element) =>
            ((e as HTMLElement).innerText || e.getAttribute('aria-label') || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 30)
        const style = (e: Element) => getComputedStyle(e)
        const visible = (e: Element) => {
            const box = e.getBoundingClientRect()
            return box.width > 1 && box.height > 1 && style(e).visibility !== 'hidden' && !e.closest('.sr-only, nextjs-portal')
        }
        const inside = (e: Element, test: (s: CSSStyleDeclaration) => boolean) => {
            for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (test(style(p))) return true
            return false
        }
        // An open dialog is the screen; what it covers does not count
        const root = document.querySelector('[role=dialog]') ?? document.body
        const content = Array.from(root.querySelectorAll('*')).filter(
            (e) =>
                visible(e) &&
                (Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim()) ||
                    /^(BUTTON|INPUT|SELECT|TEXTAREA|IMG)$/.test(e.tagName))
        )
        const scrolls = (s: CSSStyleDeclaration) => /auto|scroll/.test(s.overflowX + s.overflowY)
        const floats = (e: Element) => /fixed|sticky|absolute/.test(style(e).position) || inside(e, (s) => /fixed|sticky/.test(s.position))
        const flow = content.filter((e) => !floats(e) && !inside(e, scrolls))

        const overlapping: string[] = []
        flow.forEach((a, i) =>
            flow.slice(i + 1).forEach((b) => {
                if (a.contains(b) || b.contains(a)) return
                // A sentence wrapping around a link gives intersecting boxes but no overlapping text
                if (style(a).display === 'inline' || style(b).display === 'inline') return
                const x = a.getBoundingClientRect()
                const y = b.getBoundingClientRect()
                if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 3 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 3)
                    overlapping.push(`${label(a)} × ${label(b)}`)
            })
        )

        const offScreen = content
            .filter((e) => !inside(e, (s) => /auto|scroll/.test(s.overflowX)))
            .filter((e) => e.getBoundingClientRect().right > width + 1 || e.getBoundingClientRect().left < -1)
            .map(label)

        const cutOff = content
            .flatMap((e) => [e, ...Array.from(e.querySelectorAll('span'))])
            .filter((e) => visible(e) && style(e).overflow === 'hidden' && e.scrollWidth > e.clientWidth + 1)
            .filter((e) => !/^(INPUT|TEXTAREA)$/.test(e.tagName))
            .map(label)

        const smallTargets = Array.from(root.querySelectorAll('button, a[href], input, select, textarea, [role=tab]'))
            .filter((e) => visible(e) && style(e).display !== 'inline' && (e as HTMLInputElement).type !== 'file')
            .filter((e) => e.getBoundingClientRect().height < min - 0.5 || e.getBoundingClientRect().width < min - 0.5)
            .map((e) => `${label(e)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`)

        return {
            sidewaysScroll: Math.max(0, document.documentElement.scrollWidth - width),
            offScreen: Array.from(new Set(offScreen)),
            overlapping: Array.from(new Set(overlapping)),
            cutOff: Array.from(new Set(cutOff)),
            smallTargets: Array.from(new Set(smallTargets)),
        }
    }, minTarget)
}

export async function expectCleanLayout(page: Page, screen: string, minTarget = 44) {
    expect.soft(await layoutProblems(page, minTarget), screen).toEqual({
        sidewaysScroll: 0,
        offScreen: [],
        overlapping: [],
        cutOff: [],
        smallTargets: [],
    })
}
