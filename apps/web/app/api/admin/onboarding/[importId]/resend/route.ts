import { ok, err } from '@restaurant-qr/shared/http/apiResponse'
import { sendImportInvitations } from '@/lib/onboarding/invitations'
import { isUuid, requireSuperAdmin } from '@/lib/onboarding/requestContext'

export async function POST(_request: Request, { params }: { params: { importId: string } }) {
    const auth = await requireSuperAdmin()
    if ('response' in auth) return auth.response

    if (!isUuid(params.importId)) return err('NOT_FOUND', 'Invite not found', 404)

    try {
        return ok({ invitations: await sendImportInvitations(auth.admin, params.importId) })
    } catch (caught) {
        console.error('Resending invitations failed:', caught)
        return err('INTERNAL_ERROR', 'Failed to send invite', 500)
    }
}
