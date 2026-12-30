import { test, expect, type Page } from '@playwright/test'
import { RESTAURANT, database, dish, openMenu, resetRestaurant, signIn, useLanguage } from './support/app'
import { expectCleanLayout } from './support/layout'

const PHONES = [
    { width: 360, height: 780 },
    { width: 320, height: 568 },
]
const TABLETS = [
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
]

/** Dish names come from the seed data, so they read the same in both languages. */
async function chooseDishes(page: Page) {
    for (const name of ['Garlic Bread', 'Grilled Salmon']) {
        await dish(page, name).locator('button:has(svg.lucide-plus)').click()
    }
}

for (const locale of ['en', 'my'] as const) {
    for (const size of PHONES) {
        test(`guest screens fit ${size.width} px in ${locale}`, async ({ page }) => {
            test.setTimeout(90_000)
            await resetRestaurant()
            await useLanguage(page, locale)
            await page.setViewportSize(size)

            await openMenu(page)
            // The menu cards keep their original small buttons; each one still takes a tap just above it
            await expectCleanLayout(page, 'menu', 24)
            const add = dish(page, 'Garlic Bread').locator('button:has(svg.lucide-plus)')
            await add.scrollIntoViewIfNeeded()
            expect(await add.evaluate((button) => {
                const box = button.getBoundingClientRect()
                return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y - 6))
            })).toBe(true)
            await chooseDishes(page)
            await expectCleanLayout(page, 'menu with dishes chosen', 24)

            // The bottom bar must not cover the end of the menu
            await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
            const covered = await page.evaluate(() => {
                const bar = Array.from(document.querySelectorAll('div, button')).find(
                    (e) => /fixed|sticky/.test(getComputedStyle(e).position) && e.getBoundingClientRect().top > window.innerHeight / 2
                )
                const cards = document.querySelectorAll('section h3')
                const last = cards[cards.length - 1].getBoundingClientRect()
                return bar ? Math.max(0, last.bottom - bar.getBoundingClientRect().top) : 0
            })
            expect.soft(covered, 'px of the last dish under the cart bar').toBe(0)

            const bar = page.locator('#cart-bar')
            if (await bar.count()) {
                await bar.click()
                await expect(page.getByRole('dialog')).toBeVisible()
                await page.waitForTimeout(400)
                await expectCleanLayout(page, 'opened order')
            }
            await page.getByRole('button', { name: /^(Place Order|အော်ဒါတင်မည်)$/ }).click()
            await page.waitForURL('**/order/confirmation/**')
            await expect(page.locator('h1')).toBeVisible()
            await page.waitForTimeout(600)
            await expectCleanLayout(page, 'confirmation')
            const orderId = page.url().split('/').pop() as string

            await page.goto(`/${RESTAURANT}/1`)
            await expect(page.locator('[role=list]').first()).toBeVisible()
            await page.waitForTimeout(600)
            await expectCleanLayout(page, 'order tracker')

            await database().from('orders').update({ status: 'COMPLETED', payment_status: 'PAID' }).eq('id', orderId)
            await page.goto(`/order/success/${orderId}`)
            await expect(page.locator('h1')).toBeVisible()
            await page.waitForTimeout(600)
            await expectCleanLayout(page, 'rating')

            for (const path of ['/login', '/auth/forgot-password']) {
                await page.goto(path)
                await expect(page.locator('button[type=submit]')).toBeVisible()
                await expectCleanLayout(page, path)
            }
        })
    }
}

async function ensureSuperAdmin() {
    const auth = database().auth.admin
    const { data, error: created } = await auth.createUser({ email: 'super_admin@demo.local', password: ADMIN_PASSWORD, email_confirm: true })
    if (created && created.code !== 'email_exists') throw created
    if (data.user) {
        const { error } = await database().from('profiles').upsert({ id: data.user.id, email: 'super_admin@demo.local', role: 'super_admin', full_name: 'Demo Admin' })
        if (error) throw error
    }
}

async function seedOrders() {
    await resetRestaurant()
    const db = database()
    const { data: tables } = await db.from('tables').select('id').eq('restaurant_id', RESTAURANT).order('table_number')
    const { data: dishes } = await db.from('menu_items').select('id').eq('restaurant_id', RESTAURANT).limit(3)
    for (const table of tables!.slice(1)) {
        const { error } = await db.rpc('create_order_with_session', {
            p_restaurant_id: RESTAURANT,
            p_table_id: table.id,
            p_items: dishes!.map((d) => ({ menu_item_id: d.id, quantity: 2, special_instructions: 'No onions please, and extra sauce on the side' })),
        })
        if (error) throw error
    }
}

// The local auth server wants a mixed-case password for new accounts
const ADMIN_PASSWORD = 'Local-admin-123'

// Staff controls are held to the same 44 px; kitchen screens are tablets
const STAFF = [
    { account: 'kitchen_staff', sizes: TABLETS },
    { account: 'waiter', sizes: PHONES },
    { account: 'cashier', sizes: PHONES },
    { account: 'manager', sizes: PHONES },
    { account: 'restaurant_owner.demo1', sizes: PHONES },
    { account: 'super_admin', sizes: PHONES },
]

for (const locale of ['en', 'my'] as const) {
    for (const { account, sizes } of STAFF) {
        test(`${account} screens fit in ${locale}`, async ({ page }) => {
            await seedOrders()
            if (account === 'super_admin') await ensureSuperAdmin()
            await useLanguage(page, locale)
            await page.setViewportSize(sizes[0])
            await signIn(page, account, account === 'super_admin' ? ADMIN_PASSWORD : undefined)
            for (const size of sizes) {
                await page.setViewportSize(size)
                await page.reload()
                await page.waitForLoadState('networkidle')
                await page.waitForTimeout(800)
                await expectCleanLayout(page, `${account} at ${size.width}`)
                const tabs = page.getByRole('tab')
                if (account.startsWith('restaurant_owner')) {
                    for (let i = 1; i < 3; i++) {
                        await tabs.nth(i).click()
                        await page.waitForTimeout(1000)
                        await expectCleanLayout(page, `${account} tab ${i + 1} at ${size.width}`)
                    }
                }
            }
        })
    }
}
