import { createMockSupabaseClient, type MockProfile } from '../helpers/mockSupabaseClient'

jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/services/tableService', () => ({ deleteTable: jest.fn(), setTableActive: jest.fn() }))

import { createClient } from '@/lib/supabase/server'
import { setTableActive } from '@/lib/services/tableService'
import { PATCH } from '../../apps/web/app/api/tables/[tableId]/route'

const mockCreateClient = createClient as jest.MockedFunction<typeof createClient>
const mockSet = setTableActive as jest.MockedFunction<typeof setTableActive>

function call(profile: Omit<MockProfile, 'id'> | null, body: unknown = { is_active: false }, restaurant = 'r1') {
    mockCreateClient.mockReturnValue(
        createMockSupabaseClient({
            user: profile ? { id: 'u1' } : null,
            profile: profile ? { id: 'u1', ...profile } : null,
            resource: { id: 't1', restaurant_id: restaurant },
        }) as any
    )
    return PATCH(new Request('http://localhost/api/tables/t1', { method: 'PATCH', body: JSON.stringify(body) }), {
        params: { tableId: 't1' },
    })
}

beforeEach(() => {
    jest.clearAllMocks()
    mockSet.mockResolvedValue({ success: true })
})

describe('PATCH /api/tables/[tableId]', () => {
    it.each([
        { role: 'restaurant_owner', restaurant_id: 'r1' },
        { role: 'super_admin', restaurant_id: null },
    ])('lets $role switch a table off', async (profile) => {
        expect((await call(profile))!.status).toBe(200)
        expect(mockSet).toHaveBeenCalledWith(expect.anything(), 't1', false)
    })

    it.each(['manager', 'waiter', 'cashier', 'kitchen_staff', 'customer'])('refuses %s', async (role) => {
        expect((await call({ role, restaurant_id: 'r1' }))!.status).toBe(403)
        expect(mockSet).not.toHaveBeenCalled()
    })

    it('refuses another restaurant’s owner, a signed-out caller and a bad body', async () => {
        const owner = { role: 'restaurant_owner', restaurant_id: 'r1' }
        expect((await call(owner, { is_active: false }, 'r2'))!.status).toBe(403)
        expect((await call(null))!.status).toBe(401)
        expect((await call(owner, { is_active: 'no' }))!.status).toBe(400)
        expect((await call(owner, { is_active: false, status: 'OCCUPIED' }))!.status).toBe(400)
        expect(mockSet).not.toHaveBeenCalled()
    })
})
