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

describe('editing categories and menu items', () => {
    const serviceClient = createServiceClient()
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

    async function row(table: 'menu_items' | 'categories', id: string) {
        const { data } = await serviceClient.from(table).select('*').eq('id', id).single()
        return data!
    }

    async function addCategory(restaurantId: string, name: string): Promise<string> {
        const { data } = await serviceClient
            .from('categories')
            .insert({ restaurant_id: restaurantId, name })
            .select('id')
            .single()
        return data!.id
    }

    it('lets the owner change name, description, price and category', async () => {
        const drinks = await addCategory(own.restaurantId, 'Drinks')

        const response = await put(`/api/menu-items/${own.menuItemId}`, 'restaurant_owner', {
            name: '  Cheese Burger ',
            description: 'With cheddar',
            price: 13.75,
            category_id: drinks,
        })

        expect(response.status).toBe(200)
        expect(await row('menu_items', own.menuItemId)).toMatchObject({
            name: 'Cheese Burger',
            description: 'With cheddar',
            price: 13.75,
            category_id: drinks,
        })
    })

    it('leaves other fields alone when only the price changes', async () => {
        const before = await row('menu_items', own.menuItemId)

        await put(`/api/menu-items/${own.menuItemId}`, 'restaurant_owner', { price: 20 })

        const after = await row('menu_items', own.menuItemId)
        expect(after).toMatchObject({ price: 20, name: before.name, description: before.description })
    })

    it.each([{ name: ' ' }, { price: 0 }, { price: 100001 }, { category_id: 'nope' }])(
        'rejects %p',
        async (body) => {
            const response = await put(`/api/menu-items/${own.menuItemId}`, 'restaurant_owner', body)

            expect(response.status).toBe(400)
        }
    )

    it('does not let a manager change item details', async () => {
        const response = await put(`/api/menu-items/${own.menuItemId}`, 'manager', { price: 1 })

        expect(response.status).toBe(403)
        expect((await row('menu_items', own.menuItemId)).price).toBe(12.5)
    })

    it('answers 404 for another restaurant\'s item and category', async () => {
        const item = await put(`/api/menu-items/${other.menuItemId}`, 'restaurant_owner', { price: 1 })
        const category = await put(`/api/categories/${other.categoryId}`, 'restaurant_owner', { name: 'Taken' })

        expect([item.status, category.status]).toEqual([404, 404])
        expect((await row('menu_items', other.menuItemId)).price).toBe(12.5)
        expect((await row('categories', other.categoryId)).name).not.toBe('Taken')
    })

    it('refuses to move an item into another restaurant\'s category', async () => {
        const response = await put(`/api/menu-items/${own.menuItemId}`, 'restaurant_owner', {
            category_id: other.categoryId,
        })

        expect(response.status).toBe(400)
        expect((await row('menu_items', own.menuItemId)).category_id).toBe(own.categoryId)
    })

    it('blocks that move in the database too', async () => {
        const { email, password } = own.profiles.restaurant_owner
        const owner = await createRoleClient(email, password)

        const { error } = await owner
            .from('menu_items')
            .update({ category_id: other.categoryId })
            .eq('id', own.menuItemId)

        expect(error?.message).toContain('row-level security')
    })

    it('rejects a category name over 50 characters', async () => {
        const response = await put(`/api/categories/${own.categoryId}`, 'restaurant_owner', {
            name: 'x'.repeat(51),
        })

        expect(response.status).toBe(400)
    })
})
