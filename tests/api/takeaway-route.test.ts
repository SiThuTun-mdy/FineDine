import { resetDatabase } from '../helpers/resetDatabase'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { createAnonClient, createRoleClient, createServiceClient } from '../helpers/supabaseTestClient'

const BASE_URL = process.env.TEST_APP_URL ?? 'http://localhost:3000'

async function cookieFor(email: string, password: string): Promise<string> {
    const client = await createRoleClient(email, password)
    const {
        data: { session },
    } = await client.auth.getSession()
    const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321').hostname
    const value = Buffer.from(JSON.stringify(session)).toString('base64url')
    return `sb-${host.split('.')[0]}-auth-token=base64-${value}`
}

describe('take-away routes', () => {
    const serviceClient = createServiceClient()
    let fixture: SeedFixture

    beforeEach(async () => {
        await resetDatabase(serviceClient)
        fixture = await seedTestData(serviceClient)
    }, 60_000)

    async function place() {
        const { data, error } = await createAnonClient().rpc('create_takeaway_order', {
            p_restaurant_id: fixture.restaurantId,
            p_customer_name: 'Private Name',
            p_items: [{ menu_item_id: fixture.menuItemId, quantity: 2 }],
        })
        if (error) throw new Error(error.message)
        return data as string
    }

    async function post(role: keyof SeedFixture['profiles'], path: string, body: unknown) {
        const { email, password } = fixture.profiles[role]
        return fetch(`${BASE_URL}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: await cookieFor(email, password) },
            body: JSON.stringify(body),
        })
    }

    it('shows a guest their take-away order, without their name', async () => {
        const id = await place()

        const response = await fetch(`${BASE_URL}/api/public/takeaway/${id}`)
        const { data } = await response.json()

        expect(response.status).toBe(200)
        expect(response.headers.get('cache-control')).toContain('no-store')
        expect(data).toMatchObject({ status: 'PENDING', payment_status: 'UNPAID', pickup_number: expect.any(Number) })
        expect(JSON.stringify(data)).not.toContain('Private Name')
    })

    it('shows the change once it is paid, not a cached answer', async () => {
        const id = await place()
        const read = async () => (await (await fetch(`${BASE_URL}/api/public/takeaway/${id}`)).json()).data.payment_status

        expect(await read()).toBe('UNPAID')
        await post('cashier', '/api/payments/process', {
            order_id: id,
            amount: 27.5,
            tax_amount: 2.5,
            discount_amount: 0,
            payment_method: 'CASH',
        })
        expect(await read()).toBe('PAID')
    })

    it('does not show a dine-in order there', async () => {
        const { data: dineIn } = await createAnonClient().rpc('create_order_with_session', {
            p_restaurant_id: fixture.restaurantId,
            p_table_id: fixture.tableId,
            p_items: [{ menu_item_id: fixture.menuItemId, quantity: 1 }],
        })

        expect((await fetch(`${BASE_URL}/api/public/takeaway/${dineIn}`)).status).toBe(404)
    })

    it('opens the take-away menu to a signed-out guest', async () => {
        const response = await fetch(`${BASE_URL}/${fixture.restaurantId}/takeaway`, { redirect: 'manual' })

        expect(response.status).toBe(200)
    })

    it('takes payment and hands over through the same routes as dine-in', async () => {
        const id = await place()
        const payment = { order_id: id, amount: 27.5, tax_amount: 2.5, discount_amount: 0, payment_method: 'CASH' }

        // A super admin has no restaurant of their own, and must still reach the take-away payment
        expect((await post('super_admin', '/api/payments/process', payment)).status).toBe(200)

        for (const status of ['ACCEPTED', 'PREPARING', 'READY']) {
            expect((await post('kitchen_staff', `/api/orders/${id}/status`, { status })).status).toBe(200)
        }
        expect((await post('cashier', `/api/orders/${id}/status`, { status: 'COMPLETED' })).status).toBe(200)
    }, 30_000)

    it('does not let a cashier change a dine-in order', async () => {
        const { data: dineIn } = await createAnonClient().rpc('create_order_with_session', {
            p_restaurant_id: fixture.restaurantId,
            p_table_id: fixture.tableId,
            p_items: [{ menu_item_id: fixture.menuItemId, quantity: 1 }],
        })

        expect((await post('cashier', `/api/orders/${dineIn}/status`, { status: 'ACCEPTED' })).status).toBe(403)
    })
})
