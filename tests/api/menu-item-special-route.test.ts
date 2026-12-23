import { resetDatabase } from '../helpers/resetDatabase'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { createRoleClient, createServiceClient } from '../helpers/supabaseTestClient'

const BASE_URL = process.env.TEST_APP_URL ?? 'http://localhost:3000'
const DATE = '2026-12-23'

async function authCookie({ email, password }: { email: string; password: string }) {
    const client = await createRoleClient(email, password)
    const {
        data: { session },
    } = await client.auth.getSession()
    const name = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split('.')[0]

    return `sb-${name}-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`
}

describe('PUT /api/menu-items/[menuItemId] special_date', () => {
    const serviceClient = createServiceClient()
    let fixture: SeedFixture

    beforeEach(async () => {
        await resetDatabase(serviceClient)
        fixture = await seedTestData(serviceClient)
    }, 60_000)

    async function setSpecial(role: keyof SeedFixture['profiles'], specialDate: unknown, from = fixture) {
        return fetch(`${BASE_URL}/api/menu-items/${fixture.menuItemId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Cookie: await authCookie(from.profiles[role]) },
            body: JSON.stringify({ special_date: specialDate }),
            redirect: 'manual',
        })
    }

    async function storedDate() {
        const { data } = await serviceClient
            .from('menu_items')
            .select('special_date')
            .eq('id', fixture.menuItemId)
            .single()
        return data!.special_date
    }

    it.each(['manager', 'restaurant_owner'] as const)('lets a %s set and clear it', async (role) => {
        expect((await setSpecial(role, DATE)).status).toBe(200)
        expect(await storedDate()).toBe(DATE)

        expect((await setSpecial(role, null)).status).toBe(200)
        expect(await storedDate()).toBeNull()
    })

    it('refuses a waiter', async () => {
        expect((await setSpecial('waiter', DATE)).status).toBe(403)
        expect(await storedDate()).toBeNull()
    })

    it('rejects a malformed date', async () => {
        expect((await setSpecial('manager', 'today')).status).toBe(400)
    })

    it('does not change another restaurant\'s item', async () => {
        const other = await seedTestData(serviceClient)

        await setSpecial('manager', DATE, other)

        expect(await storedDate()).toBeNull()
    })
})
