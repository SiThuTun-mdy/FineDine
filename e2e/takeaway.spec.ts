import { test, expect, type Browser } from '@playwright/test'
import { RESTAURANT, addDish, database, dish, openMenu, resetRestaurant, signIn, useLanguage } from './support/app'
import { expectCleanLayout } from './support/layout'

// G11: take-away keeps working with the one-line cart and the order sheet

const TRACK = /^(Track Order|အော်ဒါ ခြေရာခံမည်)$/

const PHONES = [
    { width: 360, height: 780 },
    { width: 320, height: 568 },
]

async function staffPage(browser: Browser, account: string, locale: 'en' | 'my', size: { width: number; height: number }) {
    const page = await (await browser.newContext({ viewport: size })).newPage()
    await useLanguage(page, locale)
    await signIn(page, account)
    return page
}

test.beforeEach(async () => {
    await resetRestaurant()
})

for (const locale of ['en', 'my'] as const) {
    for (const size of PHONES) {
        test(`take-away from the choice to hand-over, ${size.width} px in ${locale}`, async ({ page, browser }) => {
            test.setTimeout(150_000)
            await useLanguage(page, locale)
            await page.setViewportSize(size)

            await page.goto(`/${RESTAURANT}/1`)
            const takeAway = page.getByRole('link', { name: /^(Take away|ပါဆယ်)$/ })
            await expect(takeAway).toBeVisible()
            await expectCleanLayout(page, 'dine in or take away')
            await takeAway.click()

            await expect(page.getByRole('heading', { name: 'Grilled Salmon' }).first()).toBeVisible()
            await dish(page, 'Garlic Bread').locator('button:has(svg.lucide-plus)').click()
            await dish(page, 'Garlic Bread').getByRole('textbox').fill('no butter')
            await dish(page, 'Grilled Salmon').locator('button:has(svg.lucide-plus)').click()
            await expectCleanLayout(page, 'take-away menu with dishes', 24)

            const sheet = page.getByRole('dialog')
            const name = sheet.getByRole('textbox', { name: /Your name|သင့်အမည်/ })
            await page.locator('#cart-bar').click()
            await name.fill('Aye')
            await sheet.getByRole('textbox').nth(1).fill('sauce on the side')
            await page.waitForTimeout(400)
            await expectCleanLayout(page, 'take-away order sheet')
            // Even on the smallest phone, a dish and its remark stay in view beside the name field
            expect((await sheet.getByRole('list').boundingBox())!.height).toBeGreaterThanOrEqual(110)

            // Back to menu keeps the name and both remarks
            await sheet.getByRole('button', { name: /^(Back to menu|မီနူးသို့ ပြန်သွားမည်)$/ }).click()
            await expect(sheet).toBeHidden()
            await expect(dish(page, 'Grilled Salmon').getByRole('textbox')).toHaveValue('sauce on the side')
            await page.locator('#cart-bar').click()
            await expect(name).toHaveValue('Aye')
            await sheet.getByRole('button', { name: /^(Place Order|အော်ဒါတင်မည်)$/ }).click()
            await page.waitForURL('**/order/takeaway/**')
            const orderId = page.url().split('/').pop() as string
            // The same confirmation screen as dine-in, then the same tracker
            await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
            await expect(page.locator('#pickup-number')).toBeVisible()
            await page.waitForTimeout(600)
            await expectCleanLayout(page, 'take-away confirmation')
            await page.getByRole('button', { name: TRACK }).click()
            await expect(page.locator('#takeaway-state')).toBeVisible()
            await expect(page.getByRole('list').getByRole('listitem')).toHaveCount(5)
            await page.waitForTimeout(600)
            await expectCleanLayout(page, 'pay at counter')

            const db = database()
            const order = async () => (await db.from('orders').select('status, payment_status, customer_name, table_id').eq('id', orderId).single()).data
            expect(await order()).toMatchObject({ customer_name: 'Aye', table_id: null, payment_status: 'UNPAID' })
            const { data: items } = await db.from('order_items').select('special_instructions').eq('order_id', orderId)
            expect(items!.map((i) => i.special_instructions).sort()).toEqual(['no butter', 'sauce on the side'])

            const cashier = await staffPage(browser, 'cashier', locale, size)
            await expect(cashier.locator('#takeaway-to-pay')).toBeVisible()
            await expectCleanLayout(cashier, 'cashier: to pay')
            await cashier.locator('#takeaway-to-pay').getByRole('button', { name: /^(Cash|ငွေသား)$/ }).click()
            await expect.poll(async () => (await order())?.payment_status).toBe('PAID')

            const kitchen = await staffPage(browser, 'kitchen_staff', locale, { width: 768, height: 1024 })
            await expect(kitchen.getByText('no butter')).toBeVisible()
            await expect(kitchen.getByText('sauce on the side')).toBeVisible()
            await expectCleanLayout(kitchen, 'kitchen: take-away order')
            for (const next of ['ACCEPTED', 'PREPARING', 'READY']) {
                await kitchen.getByRole('button', { name: /^(Mark order as|အော်ဒါကို .* သတ်မှတ်မည်)/ }).click()
                await expect.poll(async () => (await order())?.status).toBe(next)
            }

            await cashier.reload()
            await expect(cashier.locator('#takeaway-ready')).toBeVisible()
            await expectCleanLayout(cashier, 'cashier: ready for pick-up')
            await cashier.locator('#takeaway-ready').getByRole('button').click()
            await expect.poll(async () => (await order())?.status).toBe('COMPLETED')
            await page.reload()
            await page.getByRole('button', { name: TRACK }).click()
            await expect(page.locator('#takeaway-state')).toBeVisible()
            await page.waitForTimeout(600)
            await expectCleanLayout(page, 'collected')
        })
    }
}

test('a paid take-away order that is cancelled shows the refund to guest and cashier at 320 px in Burmese', async ({ page, browser }) => {
    const size = PHONES[1]
    await useLanguage(page, 'my')
    await page.setViewportSize(size)
    await page.goto(`/${RESTAURANT}/takeaway`)
    await dish(page, 'Garlic Bread').locator('button:has(svg.lucide-plus)').click()
    await page.locator('#cart-bar').click()
    await page.getByRole('dialog').getByRole('button', { name: 'အော်ဒါတင်မည်' }).click()
    await page.waitForURL('**/order/takeaway/**')
    const orderId = page.url().split('/').pop() as string
    const db = database()

    const cashier = await staffPage(browser, 'cashier', 'my', size)
    await cashier.locator('#takeaway-to-pay').getByRole('button', { name: 'ငွေသား' }).click()
    await expect.poll(async () => (await db.from('orders').select('payment_status').eq('id', orderId).single()).data?.payment_status).toBe('PAID')
    await db.from('orders').update({ status: 'CANCELLED' }).eq('id', orderId)
    await cashier.reload()
    await expect(cashier.locator('#takeaway-refunds')).toBeVisible()
    await expectCleanLayout(cashier, 'cashier: refund due')
    await page.reload()
    await expect(page.locator('#takeaway-state')).toBeVisible()
    await page.waitForTimeout(600)
    await expectCleanLayout(page, 'guest: refund due')
})

test('a take-away status that cannot load says so, and recovers', async ({ page }) => {
    await useLanguage(page, 'en')
    // Without the live connection, so the page cannot recover before the button is tried
    await page.routeWebSocket(/realtime/, () => {})
    await page.goto(`/${RESTAURANT}/takeaway`)
    await addDish(page, 'Garlic Bread')
    await page.locator('#cart-bar').click()
    await page.getByRole('button', { name: 'Place Order' }).click()
    await page.waitForURL('**/order/takeaway/**')

    await page.route('**/api/public/takeaway/**', (route) => route.fulfill({ status: 500, json: {} }))
    await page.reload()
    await expect(page.getByTestId('load-error')).toBeVisible()
    await page.unroute('**/api/public/takeaway/**')
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.locator('#pickup-number')).toBeVisible()
})

// Well under the 15 s fallback: only the live message can pass these
const LIVE = { timeout: 4_000 }

test('the take-away tracker follows each change live, like dine-in', async ({ page }) => {
    await useLanguage(page, 'en')
    await page.goto(`/${RESTAURANT}/takeaway`)
    await addDish(page, 'Garlic Bread')
    await page.locator('#cart-bar').click()
    await page.getByRole('button', { name: 'Place Order' }).click()
    await page.waitForURL('**/order/takeaway/**')
    const orderId = page.url().split('/').pop() as string
    await page.getByRole('button', { name: 'Track Order' }).click()
    const current = page.locator('[aria-current=step]')
    await expect(current).toHaveText('Pending')
    // Let the channel finish joining
    await page.waitForTimeout(2000)

    const db = database()
    await db.from('orders').update({ payment_status: 'PAID' }).eq('id', orderId)
    await expect(page.locator('#takeaway-state')).toHaveText('Paid. Waiting for the kitchen.', LIVE)
    await expect(page.getByText('Bill paid')).toBeVisible()
    for (const [status, label] of [['ACCEPTED', 'Accepted'], ['PREPARING', 'Preparing'], ['READY', 'Ready'], ['COMPLETED', 'Completed']]) {
        await db.from('orders').update({ status }).eq('id', orderId)
        await expect(current).toHaveText(label, LIVE)
    }
})

test('a cancelled take-away order shows the cancelled screen live', async ({ page }) => {
    await useLanguage(page, 'en')
    await page.goto(`/${RESTAURANT}/takeaway`)
    await addDish(page, 'Garlic Bread')
    await page.locator('#cart-bar').click()
    await page.getByRole('button', { name: 'Place Order' }).click()
    await page.waitForURL('**/order/takeaway/**')
    await expect(page.locator('#pickup-number')).toBeVisible()
    await page.waitForTimeout(2000)

    await database().from('orders').update({ status: 'CANCELLED' }).eq('id', page.url().split('/').pop())
    await expect(page.getByRole('heading', { name: 'Order Cancelled' })).toBeVisible(LIVE)
    await page.getByRole('button', { name: 'Back to Menu' }).click()
    await expect(page).toHaveURL(new RegExp(`${RESTAURANT}/takeaway$`))
})

test('the dine-in tracker still follows each change live', async ({ page }) => {
    await useLanguage(page, 'en')
    await openMenu(page)
    await addDish(page, 'Garlic Bread')
    await page.locator('#cart-bar').click()
    await page.getByRole('button', { name: 'Place Order' }).click()
    await page.waitForURL('**/order/confirmation/**')
    const orderId = page.url().split('/').pop() as string
    await page.getByRole('button', { name: 'Track Order' }).click()
    const current = page.locator('[aria-current=step]')
    await expect(current).toHaveText('Pending')
    // Database change feeds take a few seconds to start
    await page.waitForTimeout(5000)

    for (const [status, label] of [['ACCEPTED', 'Accepted'], ['PREPARING', 'Preparing'], ['READY', 'Ready']]) {
        await database().from('orders').update({ status }).eq('id', orderId)
        await expect(current).toHaveText(label, LIVE)
    }
})
