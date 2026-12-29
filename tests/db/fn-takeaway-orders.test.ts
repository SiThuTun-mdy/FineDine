import { resetDatabase } from '../helpers/resetDatabase'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { createAnonClient, createRoleClient, createServiceClient } from '../helpers/supabaseTestClient'

describe('take-away orders', () => {
    const serviceClient = createServiceClient()
    let fixture: SeedFixture

    beforeEach(async () => {
        await resetDatabase(serviceClient)
        fixture = await seedTestData(serviceClient)
    }, 60_000)

    const as = (role: keyof SeedFixture['profiles']) =>
        createRoleClient(fixture.profiles[role].email, fixture.profiles[role].password)

    const items = (quantity = 2) => [{ menu_item_id: fixture.menuItemId, quantity }]

    async function place(quantity = 2) {
        const { data, error } = await createAnonClient().rpc('create_takeaway_order', {
            p_restaurant_id: fixture.restaurantId,
            p_customer_name: 'Guest',
            p_items: items(quantity),
        })
        if (error) throw new Error(error.message)
        return data as string
    }

    const order = async (id: string) => (await serviceClient.from('orders').select('*').eq('id', id).single()).data!

    // 2 x 12.50 plus 10% tax
    async function pay(id: string, amount = 27.5) {
        return (await as('cashier')).rpc('pay_takeaway_order', {
            p_order_id: id,
            p_amount: amount,
            p_tax_amount: 2.5,
            p_discount_amount: 0,
            p_payment_method: 'CASH',
        })
    }

    const move = async (role: keyof SeedFixture['profiles'], id: string, status: string) =>
        (await as(role)).rpc('update_order_status', { p_order_id: id, p_new_status: status })

    it('tells a signed-out guest listening on the order when it changes, without any order data', async () => {
        const id = await place()
        const guest = createAnonClient()
        const messages: unknown[] = []
        const channel = guest.channel(`takeaway:${id}`).on('broadcast', { event: 'changed' }, (m) => messages.push(m.payload))
        await new Promise<void>((resolve) => channel.subscribe((state) => state === 'SUBSCRIBED' && resolve()))

        await pay(id)
        await move('kitchen_staff', id, 'ACCEPTED')
        for (let i = 0; i < 50 && messages.length < 2; i++) await new Promise((r) => setTimeout(r, 100))
        await guest.removeChannel(channel)

        expect(messages).toHaveLength(2)
        // Only the id Realtime adds to every message: the channel is public
        for (const message of messages) expect(Object.keys(message as object)).toEqual(['id'])
    })

    it('lets a guest order without a table, with the next pick-up number', async () => {
        const first = await order(await place())
        const second = await order(await place())

        expect(first).toMatchObject({
            order_type: 'TAKEAWAY',
            table_id: null,
            bill_id: null,
            table_session_id: null,
            status: 'PENDING',
            payment_status: 'UNPAID',
        })
        expect(second.pickup_number).toBe(first.pickup_number + 1)
    })

    it('gives orders placed at the same moment different numbers', async () => {
        const ids = await Promise.all([place(), place(), place(), place()])
        const numbers = await Promise.all(ids.map(async (id) => (await order(id)).pickup_number))

        expect(new Set(numbers).size).toBe(4)
    })

    it('refuses empty, oversized and foreign orders, and inactive restaurants', async () => {
        const call = (p_items: unknown, name = 'Guest') =>
            createAnonClient().rpc('create_takeaway_order', {
                p_restaurant_id: fixture.restaurantId,
                p_customer_name: name,
                p_items,
            })

        expect((await call([])).error).not.toBeNull()
        expect((await call(items(0))).error).not.toBeNull()
        expect((await call(items(100))).error).not.toBeNull()
        expect((await call(items(), 'x'.repeat(61))).error).not.toBeNull()
        expect((await call([{ menu_item_id: fixture.restaurantId, quantity: 1 }])).error).not.toBeNull()

        await serviceClient.from('restaurants').update({ is_active: false }).eq('id', fixture.restaurantId)
        expect((await call(items())).error?.message).toContain('Restaurant not found')
        expect((await serviceClient.from('orders').select('id')).data).toEqual([])
    })

    it('cannot reach the kitchen before payment, by any route', async () => {
        const id = await place()

        expect((await move('kitchen_staff', id, 'ACCEPTED')).error?.message).toContain('paid first')
        expect((await move('manager', id, 'ACCEPTED')).error?.message).toContain('paid first')
        // Even the server key cannot write an unpaid order past PENDING
        expect((await serviceClient.from('orders').update({ status: 'PREPARING' }).eq('id', id)).error).not.toBeNull()
        // Kitchen staff cannot even see it
        expect((await (await as('kitchen_staff')).from('orders').select('id').eq('id', id)).data).toEqual([])
        expect((await (await as('cashier')).from('orders').select('id').eq('id', id)).data).toHaveLength(1)
    })

    it('cannot be marked paid without a payment', async () => {
        const id = await place()

        for (const role of ['kitchen_staff', 'cashier', 'waiter', 'manager', 'super_admin'] as const) {
            const client = await as(role)
            await client.from('orders').update({ payment_status: 'PAID' }).eq('id', id)
            const forged = await client
                .from('orders')
                .insert({ restaurant_id: fixture.restaurantId, order_type: 'TAKEAWAY', pickup_number: 99, payment_status: 'PAID' })
            expect(forged.error).not.toBeNull()
            expect((await client.from('order_items').insert({ order_id: id, menu_item_id: fixture.menuItemId, quantity: 1, unit_price: 0 })).error).not.toBeNull()
        }

        expect((await order(id)).payment_status).toBe('UNPAID')
    }, 60_000)

    it('takes payment once, for the right amount, from counter staff only', async () => {
        const id = await place()
        const args = { p_order_id: id, p_amount: 27.5, p_tax_amount: 2.5, p_discount_amount: 0, p_payment_method: 'CASH' }

        expect((await createAnonClient().rpc('pay_takeaway_order', args)).error).not.toBeNull()
        expect((await (await as('waiter')).rpc('pay_takeaway_order', args)).error?.message).toContain('Forbidden')
        expect((await pay(id, 1)).error?.message).toContain('does not match')

        const both = await Promise.all([pay(id), pay(id)])

        expect(both.filter((r) => !r.error)).toHaveLength(1)
        expect(await order(id)).toMatchObject({ status: 'PENDING', payment_status: 'PAID' })
        expect((await serviceClient.from('payments').select('id').eq('order_id', id)).data).toHaveLength(1)
    })

    it('goes to the kitchen once paid, and the cashier hands it over', async () => {
        const id = await place()
        await pay(id)

        expect((await move('cashier', id, 'ACCEPTED')).error?.message).toContain('Forbidden')
        for (const status of ['ACCEPTED', 'PREPARING', 'READY']) {
            expect((await move('kitchen_staff', id, status)).error).toBeNull()
        }
        expect((await move('cashier', id, 'CANCELLED')).error?.message).toContain('Forbidden')
        expect((await move('cashier', id, 'COMPLETED')).error).toBeNull()
    })

    it('lets the cashier cancel only an unpaid take-away order', async () => {
        const id = await place()
        const { data: dineIn } = await createAnonClient().rpc('create_order_with_session', {
            p_restaurant_id: fixture.restaurantId,
            p_table_id: fixture.tableId,
            p_items: items(),
        })

        expect((await move('cashier', dineIn as string, 'CANCELLED')).error?.message).toContain('Forbidden')
        expect((await move('cashier', id, 'CANCELLED')).error).toBeNull()
        expect((await pay(id)).error?.message).toContain('cancelled')
    })

    it('cancels an uncollected order when it is refunded, but not a collected one', async () => {
        const waiting = await place()
        const collected = await place()
        const waitingPayment = (await pay(waiting)).data
        const collectedPayment = (await pay(collected)).data
        for (const status of ['ACCEPTED', 'PREPARING', 'READY', 'COMPLETED']) await move('manager', collected, status)

        const cashier = await as('cashier')
        await cashier.rpc('refund_payment', { p_payment_id: waitingPayment, p_reason: 'changed mind' })
        await cashier.rpc('refund_payment', { p_payment_id: collectedPayment, p_reason: 'cold' })

        expect(await order(waiting)).toMatchObject({ status: 'CANCELLED', payment_status: 'REFUNDED' })
        expect(await order(collected)).toMatchObject({ status: 'COMPLETED', payment_status: 'REFUNDED' })
    })

    it('cannot be listed by guests', async () => {
        const id = await place()
        const guest = createAnonClient()

        expect((await guest.from('orders').select('id').eq('id', id)).data).toEqual([])
        expect((await guest.from('order_items').select('id').eq('order_id', id)).data).toEqual([])
        expect((await guest.from('takeaway_counters').select('*')).error).not.toBeNull()
    })
})
