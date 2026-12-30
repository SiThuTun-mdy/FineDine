import path from 'path'
import { test, expect, type Page } from '@playwright/test'
import { RESTAURANT, database, openMenu, resetRestaurant, signIn, useLanguage } from './support/app'
import { expectCleanLayout } from './support/layout'

// A table with orders is kept, and switched off instead. Runs on the Local Bistro with Demo1's
// owner moved to it for the test, because seed.sql gives the Bistro no owner.

const OWNER = 'restaurant_owner.demo1@demo.local'
const DEMO1 = '00000000-0000-4000-8000-000000000101'
const PHONES = [
    { width: 360, height: 780 },
    { width: 320, height: 568 },
]
const WORDS = {
    en: { tab: 'Table Management', off: 'Switch off table 1', on: 'Switch on table 1', badge: 'Switched off', remove: 'Delete', kept: 'has order history' },
    my: { tab: 'စားပွဲ စီမံရန်', off: 'စားပွဲ ၁ ကို ပိတ်မည်', on: 'စားပွဲ ၁ ကို ပြန်ဖွင့်မည်', badge: 'ပိတ်ထားသည်', remove: 'ဖျက်မည်', kept: 'အော်ဒါမှတ်တမ်း' },
}

async function shot(page: Page, name: string) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(500)
    if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, `${name}.png`), fullPage: true })
}

const moveOwner = async (restaurant: string) => {
    const { error } = await database().from('profiles').update({ restaurant_id: restaurant }).eq('email', OWNER)
    if (error) throw error
}

test.beforeEach(async () => {
    await resetRestaurant()
    await database().from('tables').update({ is_active: true }).eq('restaurant_id', RESTAURANT)
    await moveOwner(RESTAURANT)
})

test.afterAll(async () => {
    await database().from('tables').update({ is_active: true }).eq('restaurant_id', RESTAURANT)
    await moveOwner(DEMO1)
})

for (const locale of ['en', 'my'] as const) {
    for (const size of PHONES) {
        test(`a used table is switched off, not deleted, at ${size.width} px in ${locale}`, async ({ browser }) => {
            test.setTimeout(100_000)
            const words = WORDS[locale]
            const db = database()
            const { data: table } = await db.from('tables').select('id').eq('restaurant_id', RESTAURANT).eq('table_number', 1).single()
            const order = await db.from('orders').insert({ restaurant_id: RESTAURANT, table_id: table!.id, status: 'COMPLETED' })
            expect(order.error).toBeNull()

            const context = await browser.newContext({ viewport: size })
            const page = await context.newPage()
            await useLanguage(page, locale)
            await signIn(page, 'restaurant_owner.demo1')
            await page.getByRole('tab', { name: words.tab }).click()

            const card = page.getByRole('button', { name: words.off }).locator('..')
            await card.locator('button').nth(1).click()
            await page.getByRole('button', { name: words.remove, exact: true }).click()
            await expect(page.getByText(words.kept)).toBeVisible()

            await page.getByRole('button', { name: words.off }).click()
            await expect(page.getByText(words.badge)).toBeVisible()
            await expectCleanLayout(page, 'tables', 44)
            await shot(page, `${size.width}-${locale}-table-off`)

            // A guest at a switched-off table cannot order
            const guest = await (await browser.newContext({ viewport: size })).newPage()
            await useLanguage(guest, locale)
            await openMenu(guest, 1)
            await guest.getByRole('button', { name: /add|ထည့်/i }).first().click()
            const view = guest.getByRole('button', { name: /view order$|အော်ဒါကြည့်မည်/i })
            if (await view.isVisible()) await view.click()
            await guest.getByRole('button', { name: /^(Place Order|အော်ဒါတင်မည်)$/ }).click()
            await expect(guest.getByText(/table not found|စားပွဲ.*မတွေ့/i)).toBeVisible()
            expect((await db.from('orders').select('id').eq('table_id', table!.id)).data).toHaveLength(1)

            // Staff no longer see it
            const waiter = await (await browser.newContext({ viewport: size })).newPage()
            await useLanguage(waiter, 'en')
            await signIn(waiter, 'waiter')
            await expect(waiter.getByText('Window 1')).toHaveCount(0)

            await page.getByRole('button', { name: words.on }).click()
            await expect(page.getByRole('button', { name: words.off })).toBeVisible()
            await context.close()
        })
    }
}
