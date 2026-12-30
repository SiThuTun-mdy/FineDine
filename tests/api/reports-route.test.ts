import readXlsxFile from 'read-excel-file/node'
import { createMockSupabaseClient, type MockProfile } from '../helpers/mockSupabaseClient'

jest.mock('@/lib/supabase/server', () => ({
    createClient: jest.fn(),
}))

jest.mock('@/lib/services/reportService', () => ({
    getSalesReport: jest.fn(),
}))

import { createClient } from '@/lib/supabase/server'
import { getSalesReport } from '@/lib/services/reportService'
import { GET } from '../../apps/web/app/api/restaurants/[restaurantId]/reports/route'
import { GET as EXPORT } from '../../apps/web/app/api/restaurants/[restaurantId]/reports/export/route'

const mockCreateClient = createClient as jest.MockedFunction<typeof createClient>
const mockGetSalesReport = getSalesReport as jest.MockedFunction<typeof getSalesReport>

const MINE = '00000000-0000-4000-8000-00000000000a'
const OTHER = '00000000-0000-4000-8000-00000000000b'
const QUERY = 'from=2026-03-01&to=2026-03-31'

const none = { count: 0, value: 0 }
const report = {
    summary: {
        grossSales: 40, discounts: 4, netSales: 36, tax: 4, received: 40,
        refunds: 0, receivedAfterRefunds: 40, paidBills: 1, averageBill: 36,
    },
    trend: [{ period: '2026-03-05', paidBills: 1, netSales: 36, received: 40, refunds: 0 }],
    orderTypes: [{ orderType: 'DINE_IN' as const, paidBills: 1, netSales: 36 }],
    paymentMethods: [{ method: 'CASH' as const, paidBills: 1, received: 40, refunds: 0 }],
    items: [{ menuItemId: 'm1', name: '=1+1', translations: { my: { name: 'ဘာဂါ' } }, quantity: 2, amount: 25 }],
    categories: [{ categoryId: 'c1', name: 'Mains', quantity: 2, amount: 25 }],
    tables: [{ tableId: 't1', tableNumber: 1, paidBills: 1, netSales: 36, averageMinutes: null }],
    hours: [{ hour: 11, orders: 1 }],
    weekdays: [{ weekday: 4, orders: 1 }],
    attention: { cancelled: none, servedUnpaid: none, cancelledPaid: none },
}

type Profile = Omit<MockProfile, 'id'> & { is_active?: boolean }

function call(route: typeof GET, profile: Profile | null, query = QUERY, restaurantId = MINE) {
    mockCreateClient.mockReturnValue(
        createMockSupabaseClient({
            user: profile ? { id: 'user-1' } : null,
            profile: profile ? ({ id: 'user-1', ...profile } as MockProfile) : null,
            resource: null,
        }) as any
    )
    return route(new Request(`http://localhost/api/restaurants/${restaurantId}/reports?${query}`), {
        params: { restaurantId },
    })
}

const owner = { role: 'restaurant_owner', restaurant_id: MINE }
const manager = { role: 'manager', restaurant_id: MINE }
const superAdmin = { role: 'super_admin', restaurant_id: null as unknown as string }

beforeEach(() => {
    jest.clearAllMocks()
    mockGetSalesReport.mockResolvedValue({ report })
})

describe('GET /api/restaurants/[restaurantId]/reports', () => {
    it.each([owner, manager, superAdmin])('gives $role the report', async (profile) => {
        const response = await call(GET, profile)

        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({ data: report })
        expect(mockGetSalesReport).toHaveBeenCalledWith(expect.anything(), MINE, {
            from: '2026-03-01',
            to: '2026-03-31',
            group: 'day',
        })
    })

    it('returns 401 when signed out', async () => {
        expect((await call(GET, null)).status).toBe(401)
    })

    it.each(['kitchen_staff', 'waiter', 'cashier', 'customer'])('returns 403 for %s', async (role) => {
        expect((await call(GET, { role, restaurant_id: MINE })).status).toBe(403)
        expect(mockGetSalesReport).not.toHaveBeenCalled()
    })

    it.each([owner, manager])('returns 403 for $role of another restaurant', async (profile) => {
        expect((await call(GET, profile, QUERY, OTHER)).status).toBe(403)
    })

    it('returns 403 for a deactivated manager', async () => {
        expect((await call(GET, { ...manager, is_active: false })).status).toBe(403)
    })

    it('returns 404 for something that is not a restaurant id', async () => {
        expect((await call(GET, superAdmin, QUERY, 'nope')).status).toBe(404)
    })

    it.each([
        '',
        'from=2026-03-01',
        'from=2026-03-02&to=2026-03-01',
        'from=2026-02-30&to=2026-03-01',
        'from=2025-01-01&to=2026-01-02',
        'from=2026-03-01&to=2026-03-02&group=year',
    ])('returns 400 for "%s"', async (query) => {
        expect((await call(GET, owner, query)).status).toBe(400)
        expect(mockGetSalesReport).not.toHaveBeenCalled()
    })

    it('returns 500 without the database’s words when the report fails', async () => {
        mockGetSalesReport.mockResolvedValue({ error: 'relation "x" does not exist' })

        const response = await call(GET, owner)

        expect(response.status).toBe(500)
        expect((await response.json()).error.message).toBe('Failed to load the report')
    })
})

describe('GET /api/restaurants/[restaurantId]/reports/export', () => {
    it.each([owner, superAdmin])('gives $role a spreadsheet', async (profile) => {
        const response = await call(EXPORT, profile)

        expect(response.status).toBe(200)
        expect(response.headers.get('Content-Disposition')).toBe(
            'attachment; filename="sales-report-2026-03-01-to-2026-03-31.xlsx"'
        )
        const sheets = await readXlsxFile(Buffer.from(await response.arrayBuffer()))
        const text = JSON.stringify(sheets)
        expect(sheets.map((s) => s.sheet)).toContain('Items sold')
        // A name that looks like a formula stays text
        expect(text).toContain('"=1+1"')
    })

    it('writes Burmese when asked', async () => {
        const response = await call(EXPORT, owner, `${QUERY}&locale=my`)

        const sheets = await readXlsxFile(Buffer.from(await response.arrayBuffer()))
        expect(JSON.stringify(sheets)).toContain('ဘာဂါ')
        expect(sheets[0].sheet).toBe('အကျဉ်းချုပ်')
    })

    it.each(['manager', 'kitchen_staff', 'waiter', 'cashier', 'customer'])('returns 403 for %s', async (role) => {
        expect((await call(EXPORT, { role, restaurant_id: MINE })).status).toBe(403)
        expect(mockGetSalesReport).not.toHaveBeenCalled()
    })

    it('returns 403 for another restaurant’s owner', async () => {
        expect((await call(EXPORT, owner, QUERY, OTHER)).status).toBe(403)
    })

    it('returns 401 when signed out and 400 for a bad period', async () => {
        expect((await call(EXPORT, null)).status).toBe(401)
        expect((await call(EXPORT, owner, 'from=x')).status).toBe(400)
    })
})
