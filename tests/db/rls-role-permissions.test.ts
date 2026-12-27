import { resetDatabase } from '../helpers/resetDatabase'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { createServiceClient, createRoleClient, createAnonClient } from '../helpers/supabaseTestClient'

describe('role permissions', () => {
    const serviceClient = createServiceClient()

    beforeEach(() => resetDatabase(serviceClient), 60_000)

    const signIn = (fixture: SeedFixture, role: keyof SeedFixture['profiles']) =>
        createRoleClient(fixture.profiles[role].email, fixture.profiles[role].password)

    const profileOf = async (userId: string) =>
        (await serviceClient.from('profiles').select('role, restaurant_id, full_name').eq('id', userId).single()).data

    const createInvite = async (fixture: SeedFixture, email: string) => {
        const { data, error } = await serviceClient
            .from('invites')
            .insert({
                email,
                role: 'waiter',
                restaurant_id: fixture.restaurantId,
                invited_by: fixture.profiles.restaurant_owner.userId,
            })
            .select('id')
            .single()
        if (error) throw new Error(error.message)
        return data.id as string
    }

    it.each(['waiter', 'cashier', 'kitchen_staff', 'manager', 'restaurant_owner', 'super_admin'] as const)(
        'a %s cannot change a role or restaurant, their own included',
        async (role) => {
            const fixture = await seedTestData(serviceClient)
            const client = await signIn(fixture, role)
            const target = fixture.profiles[role].userId
            const before = await profileOf(target)

            const byRole = await client.from('profiles').update({ role: 'super_admin' }).eq('id', target)
            const byRestaurant = await client.from('profiles').update({ restaurant_id: null }).eq('id', target)

            expect(byRole.error).not.toBeNull()
            expect(byRestaurant.error).not.toBeNull()
            expect(await profileOf(target)).toEqual(before)
        }
    )

    it('a user can still edit their own name', async () => {
        const fixture = await seedTestData(serviceClient)
        const client = await signIn(fixture, 'waiter')

        const { error } = await client
            .from('profiles')
            .update({ full_name: 'New Name' })
            .eq('id', fixture.profiles.waiter.userId)

        expect(error).toBeNull()
        expect((await profileOf(fixture.profiles.waiter.userId))?.full_name).toBe('New Name')
    })

    it('an owner cannot insert a profile', async () => {
        const fixture = await seedTestData(serviceClient)
        const client = await signIn(fixture, 'restaurant_owner')

        const { error } = await client.from('profiles').insert({
            id: '11111111-1111-1111-1111-111111111111',
            email: 'nope@test.local',
            role: 'manager',
            restaurant_id: fixture.restaurantId,
        })

        expect(error).not.toBeNull()
    })

    it('sign-up data cannot choose a role or restaurant', async () => {
        const fixture = await seedTestData(serviceClient)
        const email = `signup-${Date.now()}@test.local`

        const { data, error } = await createAnonClient().auth.signUp({
            email,
            password: 'Test-password-123',
            options: { data: { role: 'super_admin', restaurant_id: fixture.restaurantId, full_name: 'Sam' } },
        })

        expect(error).toBeNull()
        expect(await profileOf(data.user!.id)).toEqual({ role: 'customer', restaurant_id: null, full_name: 'Sam' })
    })

    it('an invited account has no role until it is approved', async () => {
        const fixture = await seedTestData(serviceClient)

        const { data, error } = await serviceClient.auth.admin.inviteUserByEmail(`invitee-${Date.now()}@test.local`, {
            data: { role: 'manager', restaurant_id: fixture.restaurantId },
        })

        expect(error).toBeNull()
        expect(await profileOf(data.user!.id)).toMatchObject({ role: 'customer', restaurant_id: null })
    })

    it('invites are not visible or writable without a matching role', async () => {
        const fixture = await seedTestData(serviceClient)
        const inviteId = await createInvite(fixture, 'someone@test.local')

        for (const client of [createAnonClient(), await signIn(fixture, 'waiter'), await signIn(fixture, 'cashier')]) {
            const read = await client.from('invites').select('id')
            await client.from('invites').update({ role: 'restaurant_owner' }).eq('id', inviteId)
            await client.from('invites').delete().eq('id', inviteId)

            expect(read.data ?? []).toEqual([])
        }

        const { data } = await serviceClient.from('invites').select('role').eq('id', inviteId).single()
        expect(data?.role).toBe('waiter')
    })

    it('an invitee can read their own invite but not change it', async () => {
        const fixture = await seedTestData(serviceClient)
        const inviteId = await createInvite(fixture, fixture.profiles.cashier.email)
        const client = await signIn(fixture, 'cashier')

        const read = await client.from('invites').select('id')
        await client.from('invites').update({ status: 'pending_approval', role: 'restaurant_owner' }).eq('id', inviteId)

        expect(read.data).toEqual([{ id: inviteId }])
        const { data } = await serviceClient.from('invites').select('role, status').eq('id', inviteId).single()
        expect(data).toEqual({ role: 'waiter', status: 'pending' })
    })

    it('an owner cannot invite a super admin', async () => {
        const fixture = await seedTestData(serviceClient)
        const client = await signIn(fixture, 'restaurant_owner')

        const { error } = await client.from('invites').insert({
            email: 'boss@test.local',
            role: 'super_admin',
            restaurant_id: fixture.restaurantId,
            invited_by: fixture.profiles.restaurant_owner.userId,
        })

        expect(error).not.toBeNull()
    })
})
