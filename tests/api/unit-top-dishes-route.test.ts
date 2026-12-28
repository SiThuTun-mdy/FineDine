import { createMockSupabaseClient, type MockProfile } from '../helpers/mockSupabaseClient'

jest.mock('@/lib/supabase/server', () => ({
    createClient: jest.fn(),
}))

jest.mock('@/lib/services/topDishesService', () => ({
    getTopDishes: jest.fn(),
}))

import { createClient } from '@/lib/supabase/server'
import { getTopDishes } from '@/lib/services/topDishesService'
import { GET } from '../../apps/web/app/api/restaurants/[restaurantId]/top-dishes/route'

const mockCreateClient = createClient as jest.MockedFunction<typeof createClient>
const mockGetTopDishes = getTopDishes as jest.MockedFunction<typeof getTopDishes>

const RESTAURANT_A = 'rest-a'
const RESTAURANT_B = 'rest-b'
const USER_ID = 'user-1'
const QUERY = 'weekStart=2026-12-21T00:00:00.000Z&monthStart=2026-12-01T00:00:00.000Z'

function callRoute(profile: Omit<MockProfile, 'id'> | null, query = QUERY) {
    mockCreateClient.mockReturnValue(
        createMockSupabaseClient({
            user: profile ? { id: USER_ID } : null,
            profile: profile ? { id: USER_ID, ...profile } : null,
            resource: null,
        }) as any
    )
    return GET(new Request(`http://localhost/api/restaurants/${RESTAURANT_A}/top-dishes?${query}`), {
        params: { restaurantId: RESTAURANT_A },
    })
}

describe('GET /api/restaurants/[restaurantId]/top-dishes', () => {
    beforeEach(() => {
        jest.clearAllMocks()
        mockGetTopDishes.mockResolvedValue({ dishes: [] })
    })

    it('returns the week and month lists to the manager', async () => {
        const dish = { menuItemId: 'm1', name: 'Burger', quantity: 3 }
        mockGetTopDishes.mockResolvedValueOnce({ dishes: [dish] })

        const response = await callRoute({ role: 'manager', restaurant_id: RESTAURANT_A })

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({ data: { week: [dish], month: [] } })
    })

    it('returns 401 when not authenticated', async () => {
        const response = await callRoute(null)

        expect(response.status).toBe(401)
        expect(mockGetTopDishes).not.toHaveBeenCalled()
    })

    it.each(['super_admin', 'restaurant_owner', 'kitchen_staff', 'waiter', 'cashier', 'customer'])(
        'returns 403 for %s',
        async (role) => {
            const response = await callRoute({ role, restaurant_id: RESTAURANT_A })

            expect(response.status).toBe(403)
            expect(mockGetTopDishes).not.toHaveBeenCalled()
        }
    )

    it('returns 403 for a manager of another restaurant', async () => {
        const response = await callRoute({ role: 'manager', restaurant_id: RESTAURANT_B })

        expect(response.status).toBe(403)
    })

    it('returns 400 for a missing or malformed period', async () => {
        const response = await callRoute(
            { role: 'manager', restaurant_id: RESTAURANT_A },
            'weekStart=yesterday'
        )

        expect(response.status).toBe(400)
    })

    it('returns 500 when the lookup fails', async () => {
        mockGetTopDishes.mockResolvedValueOnce({ error: 'boom' })

        const response = await callRoute({ role: 'manager', restaurant_id: RESTAURANT_A })

        expect(response.status).toBe(500)
    })
})
