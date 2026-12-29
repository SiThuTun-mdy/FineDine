import { ok, err } from '@restaurant-qr/shared/http/apiResponse'
import { createClient } from '@/lib/supabase/server'
import { updateOrderStatusSchema } from '@restaurant-qr/shared'
import { updateOrderStatus } from '@/lib/services/orderStatusService'

// A cashier may only hand over or cancel take-away orders; update_order_status() enforces that
const ALLOWED_ROLES = ['kitchen_staff', 'manager', 'restaurant_owner', 'super_admin', 'cashier']

export async function POST(
    request: Request,
    { params }: { params: { orderId: string } }
) {
    const supabase = createClient()

    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return err('UNAUTHORIZED', 'Unauthorized', 401)
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('role, restaurant_id')
        .eq('id', user.id)
        .single()

    if (!profile || !ALLOWED_ROLES.includes(profile.role)) {
        return err('FORBIDDEN', 'Forbidden', 403)
    }

    // Restaurant-membership check: ensure the order belongs to the user's restaurant.
    // super_admin (restaurant_id = null) bypasses this check.
    if (profile.restaurant_id !== null) {
        const { data: order } = await supabase
            .from('orders')
            .select('restaurant_id')
            .eq('id', params.orderId)
            .single()

        if (!order) {
            return err('NOT_FOUND', 'Not found', 404)
        }

        if (order.restaurant_id !== profile.restaurant_id) {
            return err('FORBIDDEN', 'Forbidden', 403)
        }
    }

    const body = await request.json().catch(() => null)
    const parsed = updateOrderStatusSchema.safeParse(body)

    if (!parsed.success) {
        return err(
            'VALIDATION_ERROR',
            parsed.error.errors.map((e) => e.message).join(', '),
            400
        )
    }

    const result = await updateOrderStatus(supabase, params.orderId, parsed.data.status)

    if ('error' in result) {
        const status = result.error.includes('Forbidden') ? 403 : 422
        const code = status === 403 ? 'FORBIDDEN' : 'CONFLICT'
        return err(code, result.error, status)
    }

    return ok(result, 200)
}
