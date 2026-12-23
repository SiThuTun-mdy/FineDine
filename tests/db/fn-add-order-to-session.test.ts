import { resetDatabase } from '../helpers/resetDatabase'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { createAnonClient, createRoleClient, createServiceClient } from '../helpers/supabaseTestClient'

describe('add_order_to_session', () => {
    const serviceClient = createServiceClient()
    const guest = createAnonClient()
    let fixture: SeedFixture

    beforeEach(async () => {
        await resetDatabase(serviceClient)
        fixture = await seedTestData(serviceClient)
    }, 60_000)

    const items = (quantity = 1, menuItemId = fixture.menuItemId) => [
        { menu_item_id: menuItemId, quantity, special_instructions: null },
    ]

    async function placeFirstOrder(): Promise<string> {
        const { data, error } = await guest.rpc('create_order_with_session', {
            p_restaurant_id: fixture.restaurantId,
            p_table_id: fixture.tableId,
            p_items: items(),
        })
        if (error) throw new Error(error.message)
        return data
    }

    const addOrder = (p_items: unknown = items()) =>
        guest.rpc('add_order_to_session', {
            p_restaurant_id: fixture.restaurantId,
            p_table_id: fixture.tableId,
            p_items,
        })

    async function orderRow(id: string) {
        const { data } = await serviceClient.from('orders').select('*').eq('id', id).single()
        return data!
    }

    async function tableState(orderId: string) {
        const { table_session_id } = await orderRow(orderId)
        const [{ data: session }, { data: table }] = await Promise.all([
            serviceClient.from('order_sessions').select('status').eq('id', table_session_id).single(),
            serviceClient.from('tables').select('status').eq('id', fixture.tableId).single(),
        ])
        return { session: session!.status, table: table!.status }
    }

    async function pay(orderId: string, amount: number, tax: number) {
        const { email, password } = fixture.profiles.cashier
        const cashier = await createRoleClient(email, password)
        await serviceClient.from('orders').update({ status: 'READY' }).eq('id', orderId)
        const { error } = await cashier.rpc('process_payment', {
            p_order_id: orderId,
            p_amount: amount,
            p_tax_amount: tax,
        })
        expect(error).toBeNull()
    }

    it('lets a guest add a new pending order to the open bill', async () => {
        const first = await placeFirstOrder()
        await serviceClient.from('orders').update({ status: 'PREPARING' }).eq('id', first)

        const { data: second, error } = await addOrder(items(2))

        expect(error).toBeNull()
        const added = await orderRow(second)
        expect(added.status).toBe('PENDING')
        expect(added.payment_status).toBe('UNPAID')
        expect(added.table_session_id).toBe((await orderRow(first)).table_session_id)
        const { data: lines } = await serviceClient
            .from('order_items')
            .select('quantity, unit_price')
            .eq('order_id', second)
        expect(lines).toEqual([{ quantity: 2, unit_price: 12.5 }])
    })

    it('keeps the table open until every order is paid', async () => {
        const first = await placeFirstOrder()
        const { data: second } = await addOrder()

        await pay(first, 13.75, 1.25)
        expect(await tableState(first)).toEqual({ session: 'ACTIVE', table: 'OCCUPIED' })

        await pay(second, 13.75, 1.25)
        expect(await tableState(first)).toEqual({ session: 'CLOSED', table: 'AVAILABLE' })
    })

    it('does not wait for a cancelled order', async () => {
        const first = await placeFirstOrder()
        const { data: second } = await addOrder()
        await serviceClient.from('orders').update({ status: 'CANCELLED' }).eq('id', second)

        await pay(first, 13.75, 1.25)

        expect(await tableState(first)).toEqual({ session: 'CLOSED', table: 'AVAILABLE' })
    })

    it('refuses when the table has no open bill', async () => {
        const { error } = await addOrder()

        expect(error!.message).toContain('no open bill')
    })

    it('refuses an empty order, a zero quantity and an unavailable item', async () => {
        await placeFirstOrder()

        expect((await addOrder([])).error!.message).toContain('no items')
        expect((await addOrder(items(0))).error).not.toBeNull()
        await serviceClient.from('menu_items').update({ is_available: false }).eq('id', fixture.menuItemId)
        expect((await addOrder()).error!.message).toContain('not available')

        const { data } = await serviceClient.from('orders').select('id')
        expect(data).toHaveLength(1)
    })

    it('refuses an item from another restaurant', async () => {
        await placeFirstOrder()
        const other = await seedTestData(serviceClient)

        const { error } = await addOrder(items(1, other.menuItemId))

        expect(error!.message).toContain('Menu item not found')
    })

    it('refuses staff accounts', async () => {
        await placeFirstOrder()
        const { email, password } = fixture.profiles.waiter
        const waiter = await createRoleClient(email, password)

        const { error } = await waiter.rpc('add_order_to_session', {
            p_restaurant_id: fixture.restaurantId,
            p_table_id: fixture.tableId,
            p_items: items(),
        })

        expect(error!.message).toContain('Forbidden')
    })
})
