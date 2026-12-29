import { readFileSync } from 'fs'
import path from 'path'
import { createClient } from '@supabase/supabase-js'
import { expect, type Locator, type Page } from '@playwright/test'

// These checks need the local Supabase with supabase/seed.sql, and apps/web/.env.local pointing at it

export const RESTAURANT = '00000000-0000-4000-8000-000000000001'

function env(name: string): string {
    const line = readFileSync(path.join(__dirname, '../../apps/web/.env.local'), 'utf8')
        .split('\n')
        .find((l) => l.startsWith(`${name}=`))
    if (!line) throw new Error(`${name} is missing from apps/web/.env.local`)
    return line.slice(name.length + 1).replace(/^"|"$/g, '')
}

export function database() {
    const url = env('NEXT_PUBLIC_SUPABASE_URL')
    // The checks delete data: never let them near a hosted project
    if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error(`Refusing to run against ${url}`)
    return createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
}

/** No orders, free tables, nothing special and everything available. */
export async function resetRestaurant() {
    const db = database()
    const { data: orders } = await db.from('orders').select('id').eq('restaurant_id', RESTAURANT)
    const ids = (orders ?? []).map((o) => o.id)
    if (ids.length) {
        for (const table of ['ratings', 'payments', 'order_items']) await db.from(table).delete().in('order_id', ids)
        await db.from('orders').delete().in('id', ids)
    }
    const { data: tables } = await db.from('tables').select('id').eq('restaurant_id', RESTAURANT)
    const tableIds = (tables ?? []).map((t) => t.id)
    await db.from('order_sessions').delete().in('table_id', tableIds)
    await db.from('bills').delete().in('table_id', tableIds)
    await db.from('tables').update({ status: 'AVAILABLE' }).eq('restaurant_id', RESTAURANT)
    const reset = await db.from('menu_items').update({ is_available: true, is_sold_out: false, special_date: null }).eq('restaurant_id', RESTAURANT)
    if (reset.error) throw reset.error
}

export async function useLanguage(page: Page, locale: 'en' | 'my') {
    await page.context().addCookies([{ name: 'NEXT_LOCALE', value: locale, url: 'http://localhost:3000' }])
}

/** A table visit with no open bill is first asked: dine in or take away. */
export async function chooseDineIn(page: Page) {
    await page.getByRole('button', { name: /^(Dine in|ဆိုင်မှာစားမည်)$/ }).click()
}

export async function openMenu(page: Page, table = 1) {
    await page.goto(`/${RESTAURANT}/${table}`)
    await chooseDineIn(page)
    await expect(page.getByRole('heading', { name: 'Grilled Salmon' }).first()).toBeVisible()
}

/** The row or card of one dish: the closest element that holds its name and its buttons. */
export function dish(page: Page, name: string, occurrence = 0): Locator {
    return page.getByRole('heading', { name, level: 3 }).nth(occurrence).locator('xpath=ancestor::*[.//button][1]')
}

export const addDish = (page: Page, name: string, occurrence = 0) =>
    dish(page, name, occurrence).getByRole('button', { name: /add/i }).click()

export const more = (scope: Locator) => scope.locator('button:has(svg.lucide-plus)').click()
export const fewer = (scope: Locator) => scope.locator('button:has(svg.lucide-minus)').click()

/** Opens the order if the screen keeps it behind a one-line bar. */
export async function openCart(page: Page) {
    const bar = page.getByRole('button', { name: /view order$/i })
    if (await bar.isVisible()) await bar.click()
}

export async function closeCart(page: Page) {
    const back = page.getByRole('button', { name: /back to menu/i })
    if (await back.isVisible()) await back.click()
}

export async function placeOrder(page: Page) {
    await openCart(page)
    await page.getByRole('button', { name: 'Place Order' }).click()
}

export async function orderAndConfirm(page: Page) {
    await placeOrder(page)
    await page.waitForURL('**/order/confirmation/**')
    return page.url().split('/').pop() as string
}

export async function signIn(page: Page, account: string, password = 'password') {
    await page.goto('/login')
    await page.fill('#email', `${account}@demo.local`)
    await page.fill('input[type=password]', password)
    await page.click('button[type=submit]')
    await page.waitForURL((url) => !url.pathname.startsWith('/login'))
}
