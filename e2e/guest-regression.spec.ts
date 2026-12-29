import { test, expect } from '@playwright/test'
import { toRestaurantDate } from '../packages/shared/src'
import {
    RESTAURANT, addDish, closeCart, database, dish, fewer, more, openCart, openMenu, orderAndConfirm, placeOrder,
    resetRestaurant, signIn, useLanguage,
} from './support/app'

// Existing guest features that the mobile-first redesign must keep (G1–G10 in the plan)

test.use({ viewport: { width: 360, height: 780 }, hasTouch: true })

test.beforeEach(async ({ page }) => {
    await resetRestaurant()
    await useLanguage(page, 'en')
})

test('G1 a remark on each dish reaches the kitchen and the manager', async ({ page, browser }) => {
    await openMenu(page)
    await addDish(page, 'Garlic Bread')
    await dish(page, 'Garlic Bread').getByRole('textbox').fill('no butter')
    await addDish(page, 'Grilled Salmon')
    await dish(page, 'Grilled Salmon').getByRole('textbox').fill('sauce on the side')
    await more(dish(page, 'Garlic Bread'))
    await openCart(page)
    await closeCart(page)
    await expect(dish(page, 'Garlic Bread').getByRole('textbox')).toHaveValue('no butter')
    await orderAndConfirm(page)

    for (const [account, open] of [['kitchen_staff', false], ['manager', true]] as const) {
        const staff = await (await browser.newContext()).newPage()
        await useLanguage(staff, 'en')
        await signIn(staff, account)
        if (open) await staff.getByText('Table 1').first().click()
        for (const [name, remark] of [['Garlic Bread', 'no butter'], ['Grilled Salmon', 'sauce on the side']]) {
            // The closest element holding the remark must be the one naming its dish
            const row = staff.getByText(remark).locator(`xpath=ancestor::*[contains(., "${name}")][1]`)
            const other = name === 'Garlic Bread' ? 'Grilled Salmon' : 'Garlic Bread'
            await expect(row.first()).toBeVisible()
            await expect(row.first()).not.toContainText(other)
        }
        await staff.context().close()
    }
})

test('G2 quantities and total follow every change, and zero removes the dish', async ({ page }) => {
    await openMenu(page)
    await addDish(page, 'Garlic Bread')
    await addDish(page, 'Grilled Salmon')
    await more(dish(page, 'Grilled Salmon'))
    await expect(page.getByText('50.50 Ks').last()).toBeVisible()
    await fewer(dish(page, 'Grilled Salmon'))
    await fewer(dish(page, 'Grilled Salmon'))
    await expect(dish(page, 'Grilled Salmon').getByRole('button', { name: /add/i })).toBeVisible()
    await expect(page.getByText('6.50 Ks').last()).toBeVisible()
})

test("G3 today's special is one order line wherever it was added from", async ({ page }) => {
    const today = toRestaurantDate(new Date())
    await database().from('menu_items').update({ special_date: today }).eq('restaurant_id', RESTAURANT).eq('name', 'Garlic Bread')
    await openMenu(page)
    await expect(page.getByRole('heading', { name: "Today's Special" })).toBeVisible()
    await addDish(page, 'Garlic Bread', 0)
    await more(dish(page, 'Garlic Bread', 1))
    await orderAndConfirm(page)
    await expect(page.getByText('2× Garlic Bread')).toBeVisible()
})

test('G4 a category shortcut shows its section below the header', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 420 })
    await openMenu(page)
    const shortcut = page.getByRole('link', { name: 'Desserts' })
    await shortcut.click()
    const heading = page.getByRole('heading', { name: 'Desserts' })
    await expect(heading).toBeInViewport()
    await expect
        .poll(async () => (await heading.boundingBox())!.y - ((await shortcut.boundingBox())!.y + (await shortcut.boundingBox())!.height))
        .toBeGreaterThanOrEqual(0)
})

test('G5 an unavailable dish is not listed', async ({ page }) => {
    await database().from('menu_items').update({ is_available: false }).eq('restaurant_id', RESTAURANT).eq('name', 'Chocolate Cake')
    await openMenu(page)
    await expect(page.getByRole('heading', { name: 'Chocolate Cake' })).toHaveCount(0)
})

test('G6 the language can be switched both ways', async ({ page }) => {
    await openMenu(page)
    await page.getByRole('button', { name: 'မြန်မာ' }).click()
    await expect(page.getByText('၆.၅၀ ကျပ်')).toBeVisible()
    await page.getByRole('button', { name: 'English' }).click()
    await expect(page.getByText('6.50 Ks')).toBeVisible()
})

test('G7 the order belongs to the table in the QR code', async ({ page }) => {
    await openMenu(page, 3)
    await addDish(page, 'Garlic Bread')
    await orderAndConfirm(page)
    await expect(page.getByText('Patio 1')).toBeVisible()
})

test('G8 a failed order keeps the dishes and remarks', async ({ page }) => {
    await openMenu(page)
    await addDish(page, 'Garlic Bread')
    await dish(page, 'Garlic Bread').getByRole('textbox').fill('no butter')
    await page.route('**/rpc/create_order_with_session', (route) =>
        route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Kitchen is closed"}' })
    )
    await placeOrder(page)
    await expect(page.getByRole('alert').filter({ hasText: 'Kitchen is closed' })).toBeVisible()
    await closeCart(page)
    await expect(dish(page, 'Garlic Bread').getByRole('textbox')).toHaveValue('no butter')
})

test('G9 a returning guest sees the open bill and can order more', async ({ page }) => {
    await openMenu(page)
    await addDish(page, 'Garlic Bread')
    await orderAndConfirm(page)

    await page.goto(`/${RESTAURANT}/1`)
    await expect(page.getByText('Bill total')).toBeVisible()
    await expect(page.getByText('7.04 Ks')).toBeVisible()
    await page.getByRole('button', { name: 'Order more' }).click()
    await page.getByRole('button', { name: 'View orders' }).click()
    await page.getByRole('button', { name: 'Order more' }).click()
    await addDish(page, 'Chocolate Cake')
    await orderAndConfirm(page)

    await page.goto(`/${RESTAURANT}/1`)
    await expect(page.getByText('15.70 Ks')).toBeVisible()
})

test('G10 a paid order can be rated', async ({ page }) => {
    await openMenu(page)
    await addDish(page, 'Garlic Bread')
    const orderId = await orderAndConfirm(page)
    const paid = await database().from('orders').update({ status: 'COMPLETED', payment_status: 'PAID' }).eq('id', orderId)
    expect(paid.error).toBeNull()

    await page.goto(`/order/success/${orderId}`)
    await page.locator('button:has(svg.lucide-star)').nth(4).click()
    await page.getByRole('button', { name: 'Submit', exact: false }).click()
    await expect(page.getByRole('heading', { name: /thank/i })).toBeVisible()
})
