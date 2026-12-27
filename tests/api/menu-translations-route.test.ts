import { resetDatabase } from '../helpers/resetDatabase'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { createRoleClient, createServiceClient } from '../helpers/supabaseTestClient'

const BASE_URL = process.env.TEST_APP_URL ?? 'http://localhost:3000'

async function authCookie({ email, password }: { email: string; password: string }) {
    const client = await createRoleClient(email, password)
    const {
        data: { session },
    } = await client.auth.getSession()
    const name = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split('.')[0]

    return `sb-${name}-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`
}

describe('menu translations and default language', () => {
    const serviceClient = createServiceClient()
    const burmese = { my: { name: 'ဘာဂါ', description: 'အမဲသား' } }
    let own: SeedFixture
    let other: SeedFixture

    beforeEach(async () => {
        await resetDatabase(serviceClient)
        own = await seedTestData(serviceClient)
        other = await seedTestData(serviceClient)
    }, 60_000)

    async function put(path: string, role: keyof SeedFixture['profiles'], body: unknown) {
        return fetch(`${BASE_URL}${path}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Cookie: await authCookie(own.profiles[role]) },
            body: JSON.stringify(body),
            redirect: 'manual',
        })
    }

    async function row(table: 'menu_items' | 'categories' | 'restaurants', id: string) {
        const { data } = await serviceClient.from(table).select('*').eq('id', id).single()
        return data!
    }

    async function pageLanguage(path: string, cookie = '') {
        const response = await fetch(`${BASE_URL}${path}`, { headers: cookie ? { Cookie: cookie } : {} })
        return (await response.text()).match(/<html lang="(\w+)"/)?.[1]
    }

    it.each(['restaurant_owner', 'manager'] as const)('lets the %s translate the menu', async (role) => {
        const item = await put(`/api/menu-items/${own.menuItemId}`, role, { translations: burmese })
        const category = await put(`/api/categories/${own.categoryId}`, role, {
            translations: { my: { name: 'ဟင်းလျာ' } },
        })

        expect([item.status, category.status]).toEqual([200, 200])
        expect((await row('menu_items', own.menuItemId)).translations).toEqual(burmese)
        expect((await row('categories', own.categoryId)).translations).toEqual({ my: { name: 'ဟင်းလျာ' } })
    })

    it('does not let a waiter or another restaurant translate the menu', async () => {
        const waiter = await put(`/api/menu-items/${own.menuItemId}`, 'waiter', { translations: burmese })
        const foreign = await put(`/api/menu-items/${other.menuItemId}`, 'restaurant_owner', { translations: burmese })

        expect([waiter.status, foreign.status]).toEqual([403, 404])
        expect((await row('menu_items', own.menuItemId)).translations).toEqual({})
        expect((await row('menu_items', other.menuItemId)).translations).toEqual({})
    })

    it("lets the owner set only a supported default language", async () => {
        const bad = await put(`/api/restaurants/${own.restaurantId}`, 'restaurant_owner', { default_locale: 'fr' })
        const good = await put(`/api/restaurants/${own.restaurantId}`, 'restaurant_owner', { default_locale: 'my' })

        expect([bad.status, good.status]).toEqual([400, 200])
        expect((await row('restaurants', own.restaurantId)).default_locale).toBe('my')
    })

    it("opens the menu in the restaurant's language unless the guest chose one", async () => {
        await serviceClient.from('restaurants').update({ default_locale: 'my' }).eq('id', own.restaurantId)

        expect(await pageLanguage(`/${own.restaurantId}/1`)).toBe('my')
        expect(await pageLanguage(`/${own.restaurantId}/1`, 'NEXT_LOCALE=en')).toBe('en')
        expect(await pageLanguage(`/${other.restaurantId}/1`)).toBe('en')
        // Order pages have no restaurant in the URL; the menu visit leaves a cookie
        expect(await pageLanguage('/order/success/x', `fd_restaurant=${own.restaurantId}`)).toBe('my')
    })
})
