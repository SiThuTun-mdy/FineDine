import { test, expect, type Page } from '@playwright/test'
import { addDish, chooseDineIn, openMenu, orderAndConfirm, resetRestaurant, signIn, useLanguage } from './support/app'

// Loading shows a skeleton; a failed load says so and never looks like "nothing here"

test.use({ viewport: { width: 360, height: 780 } })

test.beforeEach(async ({ page }) => {
    await resetRestaurant()
    await useLanguage(page, 'en')
})

/** Holds or fails matching requests until released. */
async function intercept(page: Page, url: RegExp, mode: 'slow' | 'fail') {
    let release = () => {}
    const released = new Promise<void>((resolve) => (release = resolve))
    await page.route(url, async (route) => {
        if (mode === 'fail') return route.fulfill({ status: 500, json: { message: 'down' } })
        await released
        await route.continue()
    })
    // A held request is let through by releasing it; only failing needs the route removed
    return async () => {
        if (mode === 'slow') release()
        else await page.unroute(url)
    }
}

async function check(page: Page, open: () => Promise<unknown>, url: RegExp, emptyText: RegExp, ready: () => Promise<unknown>) {
    const finish = await intercept(page, url, 'slow')
    await open()
    await expect(page.getByTestId('loading').first()).toBeVisible()
    await expect(page.getByText(emptyText)).toHaveCount(0)
    await finish()
    await ready()

    const restore = await intercept(page, url, 'fail')
    await page.reload()
    await expect(page.getByTestId('load-error').first()).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText(emptyText)).toHaveCount(0)
    await restore()
    await page.getByRole('button', { name: 'Try again' }).first().click()
    await ready()
}

test('guest menu', async ({ page }) => {
    await check(
        page,
        () => page.goto('/00000000-0000-4000-8000-000000000001/1'),
        /rest\/v1\/menu_categories|rest\/v1\/categories/,
        /not found/i,
        async () => {
            await chooseDineIn(page)
            await expect(page.getByRole('heading', { name: 'Garlic Bread' }).first()).toBeVisible()
        }
    )
})

test('guest order tracker', async ({ page }) => {
    await openMenu(page)
    await addDish(page, 'Garlic Bread')
    await orderAndConfirm(page)
    await check(
        page,
        () => page.goto('/00000000-0000-4000-8000-000000000001/1'),
        /rest\/v1\/bills\?.*select=id/,
        /no active orders|no orders/i,
        () => expect(page.getByText('Bill total')).toBeVisible()
    )
})

test('order confirmation', async ({ page }) => {
    await openMenu(page)
    await addDish(page, 'Garlic Bread')
    const orderId = await orderAndConfirm(page)
    await check(
        page,
        () => page.goto(`/order/confirmation/${orderId}`),
        /api\/public\/orders/,
        /not found/i,
        () => expect(page.getByText('Garlic Bread')).toBeVisible()
    )
})

const staffScreens = [
    { account: 'kitchen_staff', url: /rest\/v1\/orders/, empty: /no pending orders/i, ready: /no pending orders/i },
    { account: 'waiter', url: /rest\/v1\/tables/, empty: /0 of 0|no active orders/i, ready: /tables occupied/i },
    { account: 'cashier', url: /rest\/v1\/orders/, empty: /no bills awaiting|no recent payments/i, ready: /pending payments/i },
    { account: 'manager', url: /rest\/v1\/orders/, empty: /no orders today/i, ready: /today's orders/i },
    { account: 'restaurant_owner.demo1', url: /rest\/v1\/restaurants/, empty: /My Restaurant/, ready: /owner dashboard/i },
]

for (const screen of staffScreens) {
    test(`${screen.account} dashboard`, async ({ page }) => {
        await signIn(page, screen.account)
        const path = new URL(page.url()).pathname
        await page.goto('about:blank')
        await check(
            page,
            () => page.goto(path),
            screen.url,
            screen.empty,
            () => expect(page.getByText(screen.ready).first()).toBeVisible()
        )
    })
}

test('owner tabs', async ({ page }) => {
    await signIn(page, 'restaurant_owner.demo1')
    for (const [tab, url, empty] of [
        [1, /api\/tables/, /no tables/i],
        [2, /api\/staff/, /no staff/i],
    ] as const) {
        await page.reload()
        const restore = await intercept(page, url, 'fail')
        await page.getByRole('tab').nth(tab).click()
        await expect(page.getByTestId('load-error')).toBeVisible()
        await expect(page.getByText(empty)).toHaveCount(0)
        await restore()
        await page.getByRole('button', { name: 'Try again' }).click()
        await expect(page.getByTestId('load-error')).toHaveCount(0)
    }
})
