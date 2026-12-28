import { resetDatabase } from '../helpers/resetDatabase'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { createAnonClient, createRoleClient, createServiceClient } from '../helpers/supabaseTestClient'

describe('bills RLS', () => {
    const serviceClient = createServiceClient()
    let fixture: SeedFixture
    let billId: string

    beforeEach(async () => {
        await resetDatabase(serviceClient)
        fixture = await seedTestData(serviceClient)
        const { data, error } = await serviceClient
            .from('bills')
            .insert({ restaurant_id: fixture.restaurantId, table_id: fixture.tableId })
            .select('id')
            .single()
        expect(error).toBeNull()
        billId = data!.id
    })

    const signIn = ({ email, password }: { email: string; password: string }) =>
        createRoleClient(email, password)

    it.each([
        ['super_admin', 1],
        ['restaurant_owner', 1],
        ['manager', 1],
        ['waiter', 1],
        ['cashier', 1],
        ['kitchen_staff', 0],
    ] as const)('%s sees %i bill(s) in the restaurant', async (role, expected) => {
        const client = await signIn(fixture.profiles[role])
        const { data, error } = await client.from('bills').select('id')

        expect(error).toBeNull()
        expect(data).toHaveLength(expected)
    })

    it('hides bills from staff of another restaurant', async () => {
        const other = await seedTestData(serviceClient)
        const client = await signIn(other.profiles.manager)
        const { data } = await client.from('bills').select('id')

        expect(data).toEqual([])
    })

    it('lets an anonymous customer read an open bill but not a void one', async () => {
        const anon = createAnonClient()
        expect((await anon.from('bills').select('id')).data).toHaveLength(1)

        await serviceClient.from('bills').update({ status: 'VOID' }).eq('id', billId)
        expect((await anon.from('bills').select('id')).data).toEqual([])
    })

    it('rejects direct writes from customers and cashiers', async () => {
        const cashier = await signIn(fixture.profiles.cashier)

        for (const client of [createAnonClient(), cashier]) {
            const { error } = await client.from('bills').update({ status: 'PAID' }).eq('id', billId)
            expect(error).not.toBeNull()
        }
    })
})
