import type { SupabaseClient } from '@supabase/supabase-js'
import { canManageAccount, findUserIdByEmail, getAccountProfile } from '@/lib/services/staffAccountService'

export interface InvitationEmail {
    email: string
    role: string
    restaurantId: string
    fullName: string
    redirectTo: string
}

/** Sends invitation emails. Replace the implementation to use another email service. */
export interface InvitationMailer {
    send(invitation: InvitationEmail): Promise<{ error?: string }>
}

/** Supabase Auth's built-in invitation email. */
export function supabaseMailer(adminClient: SupabaseClient): InvitationMailer {
    return {
        async send({ email, role, restaurantId, fullName, redirectTo }) {
            const { error } = await adminClient.auth.admin.inviteUserByEmail(email, {
                redirectTo,
                // Shown by the accept page only. The role comes from the invite record.
                data: { role, restaurant_id: restaurantId, full_name: fullName },
            })
            return error ? { error: error.message } : {}
        },
    }
}

const EXPIRY_MS = 7 * 24 * 60 * 60 * 1000
const BATCH = 5

export interface InvitationStatus {
    email: string
    status: 'sent' | 'failed'
    error?: string
}

/**
 * Sends the invitations of one import that still need sending: never sent, failed, or
 * sent long enough ago to have expired. Accepted and declined ones are left alone.
 */
export async function sendImportInvitations(
    adminClient: SupabaseClient,
    importId: string,
    mailer: InvitationMailer = supabaseMailer(adminClient)
): Promise<InvitationStatus[]> {
    const { data, error } = await adminClient
        .from('invites')
        .select('id, email, role, restaurant_id, full_name, send_status, created_at')
        .eq('import_id', importId)
        .eq('status', 'pending')
        .order('email')

    if (error) throw new Error(error.message)

    const due = (data ?? []).filter(
        (i) => i.send_status !== 'sent' || Date.now() - new Date(i.created_at).getTime() > EXPIRY_MS
    )
    const redirectTo = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/auth/accept-invite`
    const results: InvitationStatus[] = []

    async function sendOne(invite: (typeof due)[number]): Promise<InvitationStatus> {
        let failure: string | undefined
        try {
            // An earlier invitation left an unused account behind; replace it
            const userId = await findUserIdByEmail(adminClient, invite.email)
            if (userId) {
                if (!canManageAccount(await getAccountProfile(adminClient, userId), invite.restaurant_id)) {
                    failure = 'This email is already registered'
                } else {
                    const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId)
                    failure = deleteError?.message
                }
            }
            failure ??= (
                await mailer.send({
                    email: invite.email,
                    role: invite.role,
                    restaurantId: invite.restaurant_id,
                    fullName: invite.full_name ?? '',
                    redirectTo,
                })
            ).error
        } catch (caught) {
            failure = caught instanceof Error ? caught.message : 'Failed to send invite'
        }

        const now = new Date().toISOString()
        await adminClient
            .from('invites')
            .update(
                failure
                    ? { send_status: 'failed', send_error: failure }
                    : // The seven days to accept start when the email goes out
                      { send_status: 'sent', send_error: null, sent_at: now, created_at: now }
            )
            .eq('id', invite.id)

        return { email: invite.email, status: failure ? 'failed' : 'sent', ...(failure && { error: failure }) }
    }

    for (let i = 0; i < due.length; i += BATCH) {
        results.push(...(await Promise.all(due.slice(i, i + BATCH).map(sendOne))))
    }

    return results
}
