import { ok, err } from '@restaurant-qr/shared/http/apiResponse'
import { isUuid, requireSuperAdmin } from '@/lib/onboarding/requestContext'

/** Invitations from uploads that nobody has accepted yet, for one restaurant. */
export async function GET(request: Request) {
    const auth = await requireSuperAdmin()
    if ('response' in auth) return auth.response

    const restaurantId = new URL(request.url).searchParams.get('restaurantId')
    if (!isUuid(restaurantId)) return err('VALIDATION_ERROR', 'restaurant_id is required', 400)

    const { data, error } = await auth.admin
        .from('invites')
        .select('email, send_status, import_id')
        .eq('restaurant_id', restaurantId)
        .eq('status', 'pending')
        .not('import_id', 'is', null)
        .order('email')

    if (error) return err('INTERNAL_ERROR', error.message, 500)

    return ok(data)
}
