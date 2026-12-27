import { resetDatabase } from '../helpers/resetDatabase'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { createServiceClient, createRoleClient } from '../helpers/supabaseTestClient'

const BASE_URL = process.env.TEST_APP_URL ?? 'http://localhost:3000'
const PASSWORD = 'Invitee-password-123'

async function cookieFor(email: string, password: string): Promise<string> {
    const client = await createRoleClient(email, password)
    const {
        data: { session },
    } = await client.auth.getSession()
    const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321').hostname
    const value = Buffer.from(JSON.stringify(session)).toString('base64url')
    return `sb-${host.split('.')[0]}-auth-token=base64-${value}`
}

const call = (path: string, cookie: string, method = 'POST', body?: unknown) =>
    fetch(`${BASE_URL}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'manual',
    })

describe('invitation approval', () => {
    const serviceClient = createServiceClient()

    beforeEach(() => resetDatabase(serviceClient), 60_000)

    const profileOf = async (userId: string) =>
        (await serviceClient.from('profiles').select('role, restaurant_id').eq('id', userId).maybeSingle()).data

    /** An invited account with a password, plus its invite record. */
    async function invite(fixture: SeedFixture, inviter: 'restaurant_owner' | 'super_admin', role: string) {
        const email = `invitee-${Date.now()}@test.local`
        const { data, error } = await serviceClient.auth.admin.inviteUserByEmail(email, {
            data: { role, restaurant_id: fixture.restaurantId },
        })
        if (error) throw new Error(error.message)
        await serviceClient.auth.admin.updateUserById(data.user.id, { password: PASSWORD, email_confirm: true })

        const record = await serviceClient
            .from('invites')
            .insert({ email, role, restaurant_id: fixture.restaurantId, invited_by: fixture.profiles[inviter].userId })
            .select('id')
            .single()
        if (record.error) throw new Error(record.error.message)

        return { email, userId: data.user.id, inviteId: record.data.id as string }
    }

    const accept = async (email: string, inviteId: string) =>
        call(`/api/staff/invites/${inviteId}/accept`, await cookieFor(email, PASSWORD), 'POST', {
            full_name: 'New Person',
            phone: '0912345',
            password: PASSWORD,
        })

    const ownerCookie = (fixture: SeedFixture) =>
        cookieFor(fixture.profiles.restaurant_owner.email, fixture.profiles.restaurant_owner.password)

    it("an owner's invite gives no role until the owner approves it", async () => {
        const fixture = await seedTestData(serviceClient)
        const invitee = await invite(fixture, 'restaurant_owner', 'waiter')

        const accepted = await accept(invitee.email, invitee.inviteId)
        expect(accepted.status).toBe(200)
        expect((await accepted.json()).data.approved).toBe(false)
        expect(await profileOf(invitee.userId)).toEqual({ role: 'customer', restaurant_id: null })

        const dashboard = await call('/staff', await cookieFor(invitee.email, PASSWORD), 'GET')
        expect(dashboard.status).toBe(307)
        expect(dashboard.headers.get('location')).toContain('/login')

        const approved = await call(`/api/staff/invites/${invitee.inviteId}/approve`, await ownerCookie(fixture))
        expect(approved.status).toBe(200)
        expect(await profileOf(invitee.userId)).toEqual({ role: 'waiter', restaurant_id: fixture.restaurantId })
    })

    it("a super admin's invite gives the role on acceptance", async () => {
        const fixture = await seedTestData(serviceClient)
        const invitee = await invite(fixture, 'super_admin', 'restaurant_owner')

        const accepted = await accept(invitee.email, invitee.inviteId)

        expect(accepted.status).toBe(200)
        expect((await accepted.json()).data.approved).toBe(true)
        expect(await profileOf(invitee.userId)).toEqual({
            role: 'restaurant_owner',
            restaurant_id: fixture.restaurantId,
        })
    })

    it('a super admin can invite an owner and the invite is recorded', async () => {
        const fixture = await seedTestData(serviceClient)
        const admin = fixture.profiles.super_admin
        const email = `owner-${Date.now()}@test.local`

        const response = await call('/api/staff/invite', await cookieFor(admin.email, admin.password), 'POST', {
            email,
            role: 'restaurant_owner',
            restaurant_id: fixture.restaurantId,
        })

        expect(response.status).toBe(201)
        const { data } = await serviceClient.from('invites').select('status, invited_by').eq('email', email).single()
        expect(data).toEqual({ status: 'pending', invited_by: admin.userId })
    })

    it.each(['approve', 'cancel', 'reject', 'resend'])(
        "%s cannot take over or remove another restaurant's account",
        async (action) => {
            const fixture = await seedTestData(serviceClient)
            const other = await seedTestData(serviceClient)
            const victim = other.profiles.waiter
            const { data: record } = await serviceClient
                .from('invites')
                .insert({
                    email: victim.email,
                    role: 'waiter',
                    restaurant_id: fixture.restaurantId,
                    invited_by: fixture.profiles.restaurant_owner.userId,
                    status: action === 'approve' ? 'pending_approval' : 'pending',
                })
                .select('id')
                .single()

            const path = `/api/staff/invites/${record!.id}${action === 'cancel' ? '' : `/${action}`}`
            await call(path, await ownerCookie(fixture), action === 'cancel' ? 'DELETE' : 'POST')

            expect(await profileOf(victim.userId)).toEqual({ role: 'waiter', restaurant_id: other.restaurantId })
        }
    )

    it('deactivating a restaurant still deactivates its staff', async () => {
        const fixture = await seedTestData(serviceClient)
        const admin = fixture.profiles.super_admin

        const response = await call(
            `/api/restaurants/${fixture.restaurantId}`,
            await cookieFor(admin.email, admin.password),
            'PATCH'
        )

        expect(response.status).toBe(200)
        const { data } = await serviceClient.from('profiles').select('is_active').eq('id', fixture.profiles.waiter.userId).single()
        expect(data?.is_active).toBe(false)
    })
})
