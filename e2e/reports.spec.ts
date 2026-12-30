import path from 'path'
import { test, expect, type Page } from '@playwright/test'
import { database, signIn, useLanguage } from './support/app'
import { expectCleanLayout } from './support/layout'

// Reports for the owner and the manager of Trattoria Demo1, which seed.sql gives both

const DEMO1 = '00000000-0000-4000-8000-000000000101'
const PHONES = [
    { width: 360, height: 780 },
    { width: 320, height: 568 },
]
const WORDS = {
    en: { reports: 'Reports', title: 'Reports', period: 'Period', export: 'Download Excel', back: 'Back to dashboard', unit: 'Ks' },
    my: { reports: 'အစီရင်ခံစာများ', title: 'အစီရင်ခံစာများ', period: 'ကာလ', export: 'Excel ဒေါင်းလုဒ်', back: 'ဒက်ရှ်ဘုတ်သို့ ပြန်ရန်', unit: 'ကျပ်' },
}
const money = (amount: number) =>
    `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(amount) ? 0 : 2 }).format(amount)} Ks`
const cents = (amount: number) => Math.round(amount * 100) / 100

async function shot(page: Page, name: string) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(500)
    if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, `${name}.png`), fullPage: true })
}

async function clearSales() {
    const db = database()
    const { data: orders } = await db.from('orders').select('id').eq('restaurant_id', DEMO1)
    const ids = (orders ?? []).map((o) => o.id)
    if (ids.length) {
        await db.from('payments').delete().in('order_id', ids)
        await db.from('order_items').delete().in('order_id', ids)
        await db.from('orders').delete().in('id', ids)
    }
    await db.from('order_sessions').delete().eq('restaurant_id', DEMO1)
    await db.from('bills').delete().eq('restaurant_id', DEMO1)
    await db.from('tables').update({ status: 'AVAILABLE' }).eq('restaurant_id', DEMO1)
}

const ok = <T>({ data, error }: { data: T; error: { message: string } | null }) => {
    if (error) throw new Error(error.message)
    return data
}

/** One paid dine-in bill with a remark on a dish, and one paid take-away order, through the real functions. */
async function sell() {
    const db = database()
    const { tax_rate } = ok(await db.from('restaurants').select('tax_rate').eq('id', DEMO1).single())!
    const dish = ok(await db.from('menu_items').select('id, price').eq('restaurant_id', DEMO1).eq('is_available', true).order('price').limit(1).single())!
    const table = ok(await db.from('tables').select('id').eq('restaurant_id', DEMO1).eq('table_number', 1).single())!
    const pay = (items: number) => ({ p_amount: cents(items + cents(items * tax_rate)), p_tax_amount: cents(items * tax_rate), p_discount_amount: 0, p_payment_method: 'CASH' })

    const dineIn = ok(
        await db.rpc('create_order_with_session', {
            p_restaurant_id: DEMO1,
            p_table_id: table.id,
            p_items: [{ menu_item_id: dish.id, quantity: 2, special_instructions: 'no onions please' }],
        })
    )
    for (const status of ['ACCEPTED', 'PREPARING', 'READY']) ok(await db.rpc('update_order_status', { p_order_id: dineIn, p_new_status: status }))
    ok(await db.rpc('process_payment', { p_order_id: dineIn, ...pay(dish.price * 2) }))

    const away = ok(await db.rpc('create_takeaway_order', { p_restaurant_id: DEMO1, p_customer_name: 'Report', p_items: [{ menu_item_id: dish.id, quantity: 1 }] }))
    ok(await db.rpc('pay_takeaway_order', { p_order_id: away, ...pay(dish.price) }))

    return { net: cents(dish.price * 3), received: pay(dish.price * 2).p_amount + pay(dish.price).p_amount }
}

const figure = (page: Page, key: string) => page.getByTestId(`figure-${key}`).locator('dd')

test.beforeEach(async () => {
    await clearSales()
})

test('owner and manager see the same figures, and only the owner can export', async ({ browser }) => {
    test.setTimeout(150_000)
    const sold = await sell()

    for (const [account, home, canExport] of [
        ['restaurant_owner.demo1', '/owner', true],
        ['manager.demo1', '/manager', false],
    ] as const) {
        const context = await browser.newContext({ acceptDownloads: true })
        const page = await context.newPage()
        await useLanguage(page, 'en')
        await signIn(page, account)

        await page.getByRole('link', { name: 'Reports' }).click()
        await expect(page).toHaveURL(`http://localhost:3000${home}/reports`)
        await expect(figure(page, 'netSales')).toHaveText(money(sold.net))
        await expect(figure(page, 'received')).toHaveText(money(cents(sold.received)))
        await expect(figure(page, 'paidBills')).toHaveText('2')
        await expect(page.getByText('no onions please')).toHaveCount(0)

        const download = page.getByRole('button', { name: 'Download Excel' })
        await expect(download).toHaveCount(canExport ? 1 : 0)
        if (canExport) {
            const [file] = await Promise.all([page.waitForEvent('download'), download.click()])
            expect(file.suggestedFilename()).toMatch(/^sales-report-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.xlsx$/)
        } else {
            const refused = await page.request.get(`/api/restaurants/${DEMO1}/reports/export?from=2026-01-01&to=2026-01-02`)
            expect(refused.status()).toBe(403)
        }

        // Yesterday had nothing
        await page.getByLabel('Period').selectOption('yesterday')
        await expect(figure(page, 'paidBills')).toHaveText('0')
        await page.getByLabel('Period').selectOption('custom')
        await page.getByLabel('From').fill('2026-02-02')
        await page.getByLabel('To', { exact: true }).fill('2026-02-01')
        await expect(page.getByText('no more than 366 days apart')).toBeVisible()

        // A sale made while the screen is open shows up by itself
        await page.getByLabel('Period').selectOption('today')
        await expect(figure(page, 'paidBills')).toHaveText('2')
        if (account === 'manager.demo1') {
            await sell()
            await expect(figure(page, 'paidBills')).toHaveText('4', { timeout: 15_000 })

            // The remark is still on the order, where it was
            await page.getByRole('link', { name: 'Back to dashboard' }).click()
            await expect(page).toHaveURL(/\/manager$/)
            await page.getByRole('button', { name: /^Table 1/ }).first().click()
            await expect(page.getByRole('dialog').getByText('no onions please')).toBeVisible()
        }
        await context.close()
    }
})

test('other roles are sent back to their own screen', async ({ page }) => {
    await useLanguage(page, 'en')
    await signIn(page, 'cashier.demo1')
    await page.goto('/owner/reports')
    await expect(page).toHaveURL(/\/cashier$/)
    await page.goto('/manager/reports')
    await expect(page).toHaveURL(/\/cashier$/)
    expect((await page.request.get(`/api/restaurants/${DEMO1}/reports?from=2026-01-01&to=2026-01-02`)).status()).toBe(403)
})

for (const locale of ['en', 'my'] as const) {
    for (const size of PHONES) {
        test(`reports fit a ${size.width} px phone in ${locale}`, async ({ browser }) => {
            test.setTimeout(150_000)
            const words = WORDS[locale]
            const id = `${size.width}-${locale}`
            await sell()

            for (const [account, name] of [['restaurant_owner.demo1', 'owner'], ['manager.demo1', 'manager']] as const) {
                const context = await browser.newContext({ viewport: size })
                const page = await context.newPage()
                await useLanguage(page, locale)
                await signIn(page, account)

                const link = page.getByRole('link', { name: words.reports })
                await expect(link).toBeVisible()
                await shot(page, `${id}-${name}-1-dashboard`)
                await link.click()

                await expect(page.getByTestId('figure-netSales')).toContainText(words.unit)
                await expectCleanLayout(page, `${name} reports`)
                await shot(page, `${id}-${name}-2-reports`)

                await page.getByLabel(words.period).selectOption('custom')
                await expect(page.locator('input[type=date]')).toHaveCount(2)
                await expect(page.getByTestId('figure-netSales')).toContainText(words.unit)
                await expectCleanLayout(page, `${name} chosen dates`)
                await context.close()
            }
        })
    }
}
