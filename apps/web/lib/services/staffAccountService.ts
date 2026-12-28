import type { SupabaseClient } from '@supabase/supabase-js'

const STAFF_ROLES = ['restaurant_owner', 'manager', 'kitchen_staff', 'waiter', 'cashier']

export interface AccountProfile {
    role: string
    restaurant_id: string | null
}

export interface StaffInvite {
    email: string
    role: string
    restaurant_id: string
    full_name: string | null
    phone: string | null
}

/**
 * Whether an invitation for `restaurantId` may change or remove this account.
 * Accounts of another restaurant, owners and super admins are never touched.
 */
export function canManageAccount(profile: AccountProfile | null, restaurantId: string): boolean {
    if (!profile || profile.role === 'customer') return true

    return (
        profile.restaurant_id === restaurantId &&
        profile.role !== 'restaurant_owner' &&
        profile.role !== 'super_admin'
    )
}

export async function getAccountProfile(
    adminClient: SupabaseClient,
    userId: string
): Promise<AccountProfile | null> {
    const { data, error } = await adminClient
        .from('profiles')
        .select('role, restaurant_id')
        .eq('id', userId)
        .maybeSingle()

    // Fail closed: an unreadable profile must not look like an unused account
    if (error) throw new Error(error.message)

    return data
}

/** Gives an invited person the role and restaurant recorded on their invitation. */
export async function createStaffProfile(
    adminClient: SupabaseClient,
    userId: string,
    invite: StaffInvite
): Promise<{ success: true } | { error: string }> {
    if (!STAFF_ROLES.includes(invite.role)) return { error: 'Invalid input' }

    const current = await getAccountProfile(adminClient, userId)
    const alreadyHasRole =
        current?.role === invite.role && current.restaurant_id === invite.restaurant_id

    if (!alreadyHasRole && !canManageAccount(current, invite.restaurant_id)) {
        return { error: 'This email is already registered' }
    }

    const { error } = await adminClient.from('profiles').upsert(
        {
            id: userId,
            email: invite.email,
            full_name: invite.full_name || '',
            phone: invite.phone || '',
            role: invite.role,
            restaurant_id: invite.restaurant_id,
            is_active: true,
        },
        { onConflict: 'id' }
    )

    return error ? { error: error.message } : { success: true }
}

/**
 * The account using this email, if any. Every account has a profile, so this finds people
 * however many users there are, unlike listing the first page of auth users.
 */
export async function findUserIdByEmail(adminClient: SupabaseClient, email: string): Promise<string | null> {
    const { data, error } = await adminClient
        .from('profiles')
        .select('id')
        .eq('email', email.toLowerCase())
        .maybeSingle()

    if (error) throw new Error(error.message)

    return data?.id ?? null
}
