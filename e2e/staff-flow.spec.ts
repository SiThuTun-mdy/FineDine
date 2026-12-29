import { test, expect, type Browser } from '@playwright/test'
import { addDish, database, dish, openMenu, orderAndConfirm, resetRestaurant, signIn, useLanguage } from './support/app'
import { expectCleanLayout } from './support/layout'

// An order still travels from the guest through kitchen, cashier and manager

async function staffPage(browser: Browser, account: string, width = 360) {
    const page = await (await browser.newContext({ viewport: { width, height: 780 } })).newPage()
    await useLanguage(page, 'en')
    await signIn(page, account)
    return page
}

test('kitchen cooks, cashier takes payment, manager sees it', async ({ page, browser }) => {
    test.setTimeout(90_000)
    await resetRestaurant()
    await useLanguage(page, 'en')
    await openMenu(page)
    await addDish(page, 'Garlic Bread')
    await dish(page, 'Garlic Bread').getByRole('textbox').fill('no butter')
    const orderId = await orderAndConfirm(page)
    const status = async () => (await database().from('orders').select('status, payment_status').eq('id', orderId).single()).data

    const kitchen = await staffPage(browser, 'kitchen_staff', 768)
    await kitchen.getByRole('button', { name: 'Reject order' }).click()
    await expectCleanLayout(kitchen, 'reject question', 44)
    await kitchen.getByRole('button', { name: 'Cancel' }).click()
    for (const next of ['ACCEPTED', 'PREPARING', 'READY']) {
        await kitchen.getByRole('button', { name: /^Mark order as/i }).click()
        await expect.poll(async () => (await status())?.status).toBe(next)
    }

    const waiter = await staffPage(browser, 'waiter', 320)
    await waiter.getByRole('button', { name: 'Show QR' }).first().click()
    await expect(waiter.getByRole('button', { name: 'Download QR' })).toBeVisible()
    await expectCleanLayout(waiter, 'table QR')

    const cashier = await staffPage(browser, 'cashier')
    await cashier.getByText('Table 1').first().click()
    const bill = cashier.getByRole('dialog')
    await expect(bill).toContainText('Garlic Bread')
    await expectCleanLayout(cashier, 'payment sheet')
    await bill.getByRole('button', { name: 'Cash' }).click()
    await expect.poll(async () => (await status())?.payment_status).toBe('PAID')
    await expect(cashier.getByRole('button', { name: 'Refund' })).toBeVisible()

    const manager = await staffPage(browser, 'manager', 320)
    await manager.getByText('Table 1').first().click()
    await expect(manager.getByRole('dialog')).toContainText('no butter')
    await expectCleanLayout(manager, 'order detail')
})
