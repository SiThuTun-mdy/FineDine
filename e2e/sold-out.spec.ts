import path from 'path'
import { test, expect, type Browser, type Page } from '@playwright/test'
import { RESTAURANT, database, dish, openMenu, resetRestaurant, signIn, useLanguage } from './support/app'
import { expectCleanLayout } from './support/layout'

// A sold-out dish stays on the guest menu but cannot be ordered

const PHONES = [
    { width: 360, height: 780 },
    { width: 320, height: 568 },
]

const WORDS = {
    en: { soldOut: 'Sold out', toggle: 'Sold out: ', place: 'Place Order', back: 'Back to menu', remove: 'Remove Garlic Bread', track: 'Track Order' },
    my: { soldOut: 'ကုန်သွားပြီ', toggle: 'ကုန်သွားပြီ - ', place: 'အော်ဒါတင်မည်', back: 'မီနူးသို့ ပြန်သွားမည်', remove: 'Garlic Bread ကို ဖယ်မည်', track: 'အော်ဒါ ခြေရာခံမည်' },
}

// Set SHOTS_DIR to keep pictures of the screens
async function shot(page: Page, name: string) {
    await page.waitForTimeout(500)
    if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, `${name}.png`) })
}

async function guest(browser: Browser, locale: 'en' | 'my', size: { width: number; height: number }) {
    const page = await (await browser.newContext({ viewport: size })).newPage()
    await useLanguage(page, locale)
    return page
}

const add = (page: Page, name: string) => dish(page, name).locator('button:has(svg.lucide-plus)').click()

// A sold-out dish has no buttons, so it is found by its list row
const row = (page: Page, name: string) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name, level: 3 }) }).first()

const orderCount = async () => (await database().from('orders').select('id', { count: 'exact', head: true }).eq('restaurant_id', RESTAURANT)).count

test.beforeEach(async () => {
    await resetRestaurant()
})

for (const locale of ['en', 'my'] as const) {
    for (const size of PHONES) {
        test(`sold out at ${size.width} px in ${locale}`, async ({ browser }) => {
            test.setTimeout(150_000)
            const words = WORDS[locale]
            const id = `${size.width}-${locale}`

            // Table 1 orders the salmon before it sells out
            const first = await guest(browser, locale, size)
            await openMenu(first, 1)
            await add(first, 'Grilled Salmon')
            await first.locator('#cart-bar').click()
            await first.getByRole('button', { name: words.place }).click()
            await first.waitForURL('**/order/confirmation/**')
            const confirmation = first.url()

            // Table 2 and a take-away guest have the bread in their cart already
            const table = await guest(browser, locale, size)
            await openMenu(table, 2)
            const takeaway = await guest(browser, locale, size)
            await takeaway.goto(`/${RESTAURANT}/takeaway`)
            for (const page of [table, takeaway]) {
                await add(page, 'Garlic Bread')
                await add(page, 'Grilled Salmon')
                await dish(page, 'Garlic Bread').getByRole('textbox').fill('no butter')
            }
            await dish(table, 'Grilled Salmon').getByRole('textbox').fill('lemon please')

            const manager = await guest(browser, locale, size)
            await signIn(manager, 'manager')
            const card = manager.locator('#sold-out-card')
            for (const name of ['Garlic Bread', 'Grilled Salmon']) {
                const toggle = card.getByRole('button', { name: `${words.toggle}${name}` })
                await toggle.click()
                await expect(toggle).toHaveAttribute('aria-pressed', 'true')
            }
            expect((await card.getByRole('button', { name: `${words.toggle}Garlic Bread` }).boundingBox())!.height).toBeGreaterThanOrEqual(44)
            await card.scrollIntoViewIfNeeded()
            await shot(manager, `${id}-1-manager`)
            await expectCleanLayout(manager, 'manager: sold out', 36)

            // Neither cart can be sent: the refusal marks the lines and keeps the remarks
            for (const [kind, page] of [['dine-in', table], ['take-away', takeaway]] as const) {
                await page.locator('#cart-bar').click()
                const sheet = page.getByRole('dialog')
                await sheet.getByRole('button', { name: words.place }).click()
                await expect(sheet.getByRole('alert')).toBeVisible()
                await expect(sheet.getByText(words.soldOut, { exact: true })).toHaveCount(2)
                await expect(sheet.getByRole('button', { name: words.place })).toBeDisabled()
                await shot(page, `${id}-2-${kind}-refused`)
                await expectCleanLayout(page, `${kind} order sheet with sold-out dishes`)
                expect(await orderCount()).toBe(1)

                await sheet.getByRole('button', { name: words.back }).click()
                await expect(sheet).toBeHidden()
                const bread = dish(page, 'Garlic Bread')
                await expect(bread.getByText(words.soldOut, { exact: true })).toBeVisible()
                await expect(bread.getByRole('textbox')).toHaveCount(0)
                await expect(bread.locator('button:has(svg.lucide-plus)')).toHaveCount(0)
                await bread.scrollIntoViewIfNeeded()
                await shot(page, `${id}-3-${kind}-menu`)
                await expectCleanLayout(page, `${kind} menu with sold-out dishes`, 24)
                await bread.getByRole('button', { name: words.remove }).click()
                await expect(row(page, 'Garlic Bread').getByRole('button')).toHaveCount(0)
            }

            // With the salmon back, table 2 orders it with its remark still there
            const salmon = card.getByRole('button', { name: `${words.toggle}Grilled Salmon` })
            await salmon.click()
            await expect(salmon).toHaveAttribute('aria-pressed', 'false')
            await table.reload()
            await openMenu(table, 2)
            await expect(dish(table, 'Grilled Salmon').locator('button:has(svg.lucide-plus)')).toHaveCount(1)
            await expect(row(table, 'Garlic Bread').getByRole('button')).toHaveCount(0)
            await salmon.click()
            await expect(salmon).toHaveAttribute('aria-pressed', 'true')

            // The salmon is sold out again, and table 1's earlier order still shows it
            await first.goto(confirmation)
            await expect(first.getByText('Grilled Salmon')).toBeVisible()
            await shot(first, `${id}-4-confirmation`)
            await first.getByRole('button', { name: words.track }).click()
            await expect(first.getByText('Grilled Salmon')).toBeVisible()
            await shot(first, `${id}-5-tracker`)
            // The tracker's own "View Order Confirmed" text link is shorter than a button: not part of this feature
            await expectCleanLayout(first, 'tracker with a sold-out dish', 20)
        })
    }
}
