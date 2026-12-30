import { test, expect } from '@playwright/test'
import { RESTAURANT, addDish, database, dish, fewer, openMenu, orderAndConfirm, resetRestaurant, useLanguage } from './support/app'

// The order footer and the one line it shrinks to

test.use({ viewport: { width: 360, height: 780 }, hasTouch: true })

test.beforeEach(async ({ page }) => {
    await resetRestaurant()
    await useLanguage(page, 'en')
    await openMenu(page)
})

test('the footer shows the count, the total and Place Order', async ({ page }) => {
    const footer = page.locator('#cart-footer')
    await expect(footer).toHaveCount(0)
    await addDish(page, 'Garlic Bread')

    await expect(footer).toContainText('1 items')
    await expect(footer).toContainText('6.50 Ks')
    await expect(footer.getByRole('button', { name: 'Place Order' })).toBeVisible()
    await expect(page.locator('#cart-bar')).toHaveCount(0)
})

test('Back to menu shrinks the footer to one line, which opens it again', async ({ page }) => {
    await addDish(page, 'Garlic Bread')
    await dish(page, 'Garlic Bread').getByRole('textbox').fill('no butter')
    await page.getByRole('button', { name: 'Back to menu' }).click()

    const bar = page.locator('#cart-bar')
    await expect(page.locator('#cart-footer')).toHaveCount(0)
    await expect(bar).toContainText('1 items · 6.50 Ks')
    expect((await bar.boundingBox())!.height).toBeLessThanOrEqual(60)

    // It stays small while more dishes are chosen
    await addDish(page, 'Grilled Salmon')
    await expect(bar).toContainText('2 items')
    await bar.click()
    await expect(page.locator('#cart-footer')).toContainText('2 items')
    await expect(dish(page, 'Garlic Bread').getByRole('textbox')).toHaveValue('no butter')
})

test('removing the last dish removes the footer, and the next order starts with it open', async ({ page }) => {
    await addDish(page, 'Garlic Bread')
    await page.getByRole('button', { name: 'Back to menu' }).click()
    await fewer(dish(page, 'Garlic Bread'))
    await expect(page.locator('#cart-bar')).toHaveCount(0)

    await addDish(page, 'Garlic Bread')
    await expect(page.locator('#cart-footer')).toBeVisible()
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
