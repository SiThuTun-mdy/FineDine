import { resetDatabase } from '../helpers/resetDatabase'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { createRoleClient, createServiceClient } from '../helpers/supabaseTestClient'

describe('a table with order history cannot be deleted', () => {
    const serviceClient = createServiceClient()
    let fixture: SeedFixture

    beforeEach(async () => {
        await resetDatabase(serviceClient)
        fixture = await seedTestData(serviceClient)
    }, 60_000)

    const addOrder = () =>
        serviceClient.from('orders').insert({ restaurant_id: fixture.restaurantId, table_id: fixture.tableId, status: 'COMPLETED' })

    const tables = async () => (await serviceClient.from('tables').select('id').eq('id', fixture.tableId)).data

    it.each(['restaurant_owner', 'manager', 'super_admin'] as const)('refuses %s and keeps the orders', async (role) => {
        await addOrder()
        const client = await createRoleClient(fixture.profiles[role].email, fixture.profiles[role].password)

        const { error } = await client.from('tables').delete().eq('id', fixture.tableId)

        expect(error?.message).toMatch('sales history')
        expect(await tables()).toHaveLength(1)
        expect((await serviceClient.from('orders').select('id')).data).toHaveLength(1)
    })

    it('still deletes a table nobody has ordered at', async () => {
        const { error } = await serviceClient.from('tables').delete().eq('id', fixture.tableId)

        expect(error).toBeNull()
        expect(await tables()).toHaveLength(0)
    })

    it('still lets a whole restaurant be deleted', async () => {
        await addOrder()

        const { error } = await serviceClient.from('restaurants').delete().eq('id', fixture.restaurantId)

        expect(error).toBeNull()
        expect(await tables()).toHaveLength(0)
    })
})
