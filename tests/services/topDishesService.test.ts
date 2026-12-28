import type { SupabaseClient } from '@supabase/supabase-js'
import { resetDatabase } from '../helpers/resetDatabase'
import { createRoleClient, createServiceClient } from '../helpers/supabaseTestClient'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { getTopDishes } from '../../apps/web/lib/services/topDishesService'

const SINCE = '2026-03-01T00:00:00.000Z'
const IN_PERIOD = '2026-03-05T12:00:00.000Z'
const BEFORE_PERIOD = '2026-02-27T12:00:00.000Z'

describe('topDishesService', () => {
    const serviceClient = createServiceClient()
    let fixture: SeedFixture
    let managerClient: SupabaseClient
    let soupId: string

    beforeEach(async () => {
        await resetDatabase(serviceClient)
        fixture = await seedTestData(serviceClient)
        const { email, password } = fixture.profiles.manager
        managerClient = await createRoleClient(email, password)

        const { data, error } = await serviceClient
            .from('menu_items')
            .insert({
                restaurant_id: fixture.restaurantId,
                category_id: fixture.categoryId,
                name: 'Test Soup',
                price: 5,
            })
            .select('id')
            .single()
        if (error) throw new Error(error.message)
        soupId = data.id
    })

    async function addOrder(
        items: { menuItemId: string; quantity: number }[],
        overrides: { created_at?: string; status?: string; payment_status?: string } = {}
    ) {
        const { data: order, error } = await serviceClient
            .from('orders')
            .insert({
                restaurant_id: fixture.restaurantId,
                table_id: fixture.tableId,
                created_at: IN_PERIOD,
                ...overrides,
            })
            .select('id')
            .single()
        if (error) throw new Error(error.message)

        const { error: itemsError } = await serviceClient.from('order_items').insert(
            items.map((item) => ({
                order_id: order.id,
                menu_item_id: item.menuItemId,
                quantity: item.quantity,
                unit_price: 5,
            }))
        )
        if (itemsError) throw new Error(itemsError.message)
    }

    it('ranks dishes by total servings across orders, as a manager', async () => {
        await addOrder([{ menuItemId: fixture.menuItemId, quantity: 2 }])
        await addOrder([{ menuItemId: soupId, quantity: 3 }])
        await addOrder([{ menuItemId: fixture.menuItemId, quantity: 2 }])

        const result = await getTopDishes(managerClient, fixture.restaurantId, SINCE)

        expect(result).toEqual({
            dishes: [
                { menuItemId: fixture.menuItemId, name: 'Test Burger', quantity: 4 },
                { menuItemId: soupId, name: 'Test Soup', quantity: 3 },
            ],
        })
    })

    it('ignores cancelled, refunded and older orders', async () => {
        const items = [{ menuItemId: fixture.menuItemId, quantity: 5 }]
        await addOrder(items, { status: 'CANCELLED' })
        await addOrder(items, { payment_status: 'REFUNDED' })
        await addOrder(items, { created_at: BEFORE_PERIOD })

        const result = await getTopDishes(managerClient, fixture.restaurantId, SINCE)

        expect(result).toEqual({ dishes: [] })
    })

    it('counts every row when there are more than one request returns', async () => {
        const items = Array.from({ length: 1001 }, () => ({ menuItemId: soupId, quantity: 1 }))
        await addOrder(items)

        const result = await getTopDishes(managerClient, fixture.restaurantId, SINCE)

        expect(result).toEqual({
            dishes: [{ menuItemId: soupId, name: 'Test Soup', quantity: 1001 }],
        })
    })

    it('does not include another restaurant', async () => {
        await addOrder([{ menuItemId: fixture.menuItemId, quantity: 1 }])
        const other = await seedTestData(serviceClient)

        const result = await getTopDishes(managerClient, other.restaurantId, SINCE)

        expect(result).toEqual({ dishes: [] })
    })
})
