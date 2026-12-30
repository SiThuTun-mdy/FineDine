import { resetDatabase } from '../helpers/resetDatabase'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { createAnonClient, createRoleClient, createServiceClient } from '../helpers/supabaseTestClient'

describe('who may read the sales report', () => {
    const serviceClient = createServiceClient()
    let fixture: SeedFixture
    let other: SeedFixture

    beforeAll(async () => {
        await resetDatabase(serviceClient)
        fixture = await seedTestData(serviceClient)
        other = await seedTestData(serviceClient)
        const { data: order } = await serviceClient
            .from('orders')
            .insert({ restaurant_id: fixture.restaurantId, table_id: fixture.tableId, status: 'COMPLETED', payment_status: 'PAID' })
            .select('id')
            .single()
        await serviceClient.from('payments').insert({
            order_id: order!.id,
            restaurant_id: fixture.restaurantId,
            amount: 10,
            total_amount: 10,
            payment_method: 'CASH',
            payment_status: 'COMPLETED',
            created_at: '2026-03-05T05:00:00Z',
        })
    }, 120_000)

    const args = () => ({
        p_restaurant_id: fixture.restaurantId,
        p_from: '2026-03-05',
        p_to: '2026-03-05',
        p_group: 'day',
    })

    const as = async (who: SeedFixture, role: keyof SeedFixture['profiles']) =>
        (await createRoleClient(who.profiles[role].email, who.profiles[role].password)).rpc('get_sales_report', args())

    it.each(['super_admin', 'restaurant_owner', 'manager'] as const)('lets %s read it', async (role) => {
        const { data, error } = await as(fixture, role)
        expect(error).toBeNull()
        expect(data.summary.received).toBe(10)
    })

    it.each(['kitchen_staff', 'waiter', 'cashier'] as const)('refuses %s', async (role) => {
        const { error } = await as(fixture, role)
        expect(error?.message).toMatch('Forbidden')
    })

    it('refuses another restaurant’s owner and manager', async () => {
        for (const role of ['restaurant_owner', 'manager'] as const) {
            expect((await as(other, role)).error?.message).toMatch('Forbidden')
        }
    })

    it('refuses a customer account and a signed-out caller', async () => {
        const email = 'guest-report@test.local'
        await serviceClient.auth.admin.createUser({ email, password: 'Test-password-123', email_confirm: true })
        const guest = await createRoleClient(email, 'Test-password-123')
        expect((await guest.rpc('get_sales_report', args())).error?.message).toMatch('Forbidden')

        const { error } = await createAnonClient().rpc('get_sales_report', args())
        expect(error?.message).toMatch('permission denied')
    })

    it('refuses a manager who has been deactivated', async () => {
        await serviceClient.from('profiles').update({ is_active: false }).eq('id', fixture.profiles.manager.userId)
        expect((await as(fixture, 'manager')).error?.message).toMatch('Forbidden')
        await serviceClient.from('profiles').update({ is_active: true }).eq('id', fixture.profiles.manager.userId)
    })
})
