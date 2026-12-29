import { test, expect } from '@playwright/test'
import { RESTAURANT, addDish, database, dish, openMenu, orderAndConfirm, resetRestaurant, useLanguage } from './support/app'

// The one-line cart bar and the order sheet

test.use({ viewport: { width: 360, height: 780 }, hasTouch: true })

test.beforeEach(async ({ page }) => {
    await resetRestaurant()
    await useLanguage(page, 'en')
    await openMenu(page)
})

const sheet = /\/1$/

test('the bar is one line with the count and total', async ({ page }) => {
    await expect(page.locator('#cart-bar')).toHaveCount(0)
    await addDish(page, 'Garlic Bread')

    const bar = page.locator('#cart-bar')
    await expect(bar).toContainText('1 items · 6.50 Ks')
    await expect(bar.locator('svg.lucide-shopping-cart')).toBeVisible()
    expect((await bar.boundingBox())!.height).toBeLessThanOrEqual(60)
})

test('Back to menu, the X and the phone Back button all keep the order', async ({ page }) => {
    await addDish(page, 'Garlic Bread')
    const dialog = page.getByRole('dialog')
    const closers = [
        () => dialog.getByRole('button', { name: 'Back to menu' }).click(),
        () => dialog.getByRole('button', { name: 'Close' }).click(),
        () => page.goBack(),
        async () => {
            // The dialog starts listening for outside taps a moment after it opens: let it finish sliding in
            await dialog.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)))
            await page.mouse.click(180, 20)
        },
    ]
    for (const close of closers) {
        await page.locator('#cart-bar').click()
        await expect(dialog).toBeVisible()
        await close()
        await expect(dialog).toBeHidden()
        await expect(page).toHaveURL(sheet)
        await expect(page.locator('#cart-bar')).toContainText('1 items')
    }
})

test('a remark edited in the sheet is the one that is ordered', async ({ page }) => {
    await addDish(page, 'Garlic Bread')
    await dish(page, 'Garlic Bread').getByRole('textbox').fill('no butter')
    await page.locator('#cart-bar').click()
    const remark = page.getByRole('dialog').getByRole('textbox')
    await expect(remark).toHaveValue('no butter')
    await remark.fill('extra butter')
    await page.getByRole('button', { name: 'Back to menu' }).click()
    await expect(dish(page, 'Garlic Bread').getByRole('textbox')).toHaveValue('extra butter')

    const orderId = await orderAndConfirm(page)
    const { data } = await database().from('order_items').select('special_instructions').eq('order_id', orderId)
    expect(data).toEqual([{ special_instructions: 'extra butter' }])
})

test('removing the last dish closes the sheet', async ({ page }) => {
    await addDish(page, 'Garlic Bread')
    await page.locator('#cart-bar').click()
    await page.getByRole('dialog').locator('button:has(svg.lucide-minus)').click()

    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.locator('#cart-bar')).toHaveCount(0)
    await expect(page).toHaveURL(sheet)
})

test('after ordering, Back returns to the menu and nothing is ordered twice', async ({ page }) => {
    await addDish(page, 'Garlic Bread')
    await orderAndConfirm(page)
    await page.goBack()
    await expect(page).toHaveURL(new RegExp(`${RESTAURANT}/1$`))
    await expect(page.getByText('Bill total')).toBeVisible()

    const { count } = await database().from('orders').select('id', { count: 'exact', head: true }).eq('restaurant_id', RESTAURANT)
    expect(count).toBe(1)
})
