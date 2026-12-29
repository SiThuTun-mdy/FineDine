import { resetDatabase } from '../helpers/resetDatabase'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { createAnonClient, createRoleClient, createServiceClient } from '../helpers/supabaseTestClient'

describe('sold-out dishes', () => {
    const serviceClient = createServiceClient()
    let fixture: SeedFixture

    beforeEach(async () => {
        await resetDatabase(serviceClient)
        fixture = await seedTestData(serviceClient)
    }, 60_000)

    const as = (role: keyof SeedFixture['profiles']) =>
        createRoleClient(fixture.profiles[role].email, fixture.profiles[role].password)

    const items = () => [{ menu_item_id: fixture.menuItemId, quantity: 1 }]

    const dineIn = () =>
        createAnonClient().rpc('create_order_with_session', {
            p_restaurant_id: fixture.restaurantId,
            p_table_id: fixture.tableId,
            p_items: items(),
        })

    const takeAway = () =>
        createAnonClient().rpc('create_takeaway_order', {
            p_restaurant_id: fixture.restaurantId,
            p_customer_name: 'Guest',
            p_items: items(),
        })

    const setSoldOut = async (value: boolean) => {
        const { error } = await serviceClient.from('menu_items').update({ is_sold_out: value }).eq('id', fixture.menuItemId)
        expect(error).toBeNull()
    }

    const count = async (table: 'orders' | 'bills' | 'order_sessions') =>
        (await serviceClient.from(table).select('id', { count: 'exact', head: true })).count

    it.each([
        ['dine-in', dineIn],
        ['take-away', takeAway],
    ])('refuses a %s order and leaves nothing behind', async (_kind, order) => {
        await setSoldOut(true)

        const { data, error } = await order()

        expect(data).toBeNull()
        expect(error?.message).toContain('Menu item is sold out')
        expect(await count('orders')).toBe(0)
        expect(await count('bills')).toBe(0)
        expect(await count('order_sessions')).toBe(0)
    })

    it('takes orders again once the dish is back', async () => {
        await setSoldOut(true)
        await setSoldOut(false)

        expect((await dineIn()).error).toBeNull()
        expect((await takeAway()).error).toBeNull()
    })

    it('still shows the dish to a guest, on the menu and on an order placed earlier', async () => {
        const { data: orderId } = await dineIn()
        await setSoldOut(true)
        const guest = createAnonClient()

        const menu = await guest.from('menu_items').select('name, is_sold_out').eq('id', fixture.menuItemId)
        const lines = await guest.from('order_items').select('menu_item:menu_items(name)').eq('order_id', orderId)

        expect(menu.data).toMatchObject([{ is_sold_out: true }])
        expect((lines.data?.[0] as unknown as { menu_item: { name: string } | null }).menu_item).not.toBeNull()
    })

    it.each(['manager', 'restaurant_owner'] as const)('lets a %s mark a dish sold out', async (role) => {
        const { data } = await (await as(role))
            .from('menu_items')
            .update({ is_sold_out: true })
            .eq('id', fixture.menuItemId)
            .select('is_sold_out')

        expect(data).toEqual([{ is_sold_out: true }])
    })

    it.each(['cashier', 'kitchen_staff', 'waiter', 'guest'] as const)('does not let %s change it', async (role) => {
        const client = role === 'guest' ? createAnonClient() : await as(role)

        await client.from('menu_items').update({ is_sold_out: true }).eq('id', fixture.menuItemId)
        const { data } = await serviceClient.from('menu_items').select('is_sold_out').eq('id', fixture.menuItemId).single()

        expect(data?.is_sold_out).toBe(false)
    })
})
