import { ok, err } from '@restaurant-qr/shared/http/apiResponse'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
// Without this Next.js keeps the database's first answer, and the status never changes
export const fetchCache = 'force-no-store'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * One take-away order, for the guest who placed it: its random id is the only key.
 * Guests have no database access to these orders, so they cannot be listed.
 * Uses the server key: keep the filter on order_type and the list of fields strict.
 */
export async function GET(_request: Request, { params }: { params: { orderId: string } }) {
    if (!UUID.test(params.orderId)) return err('VALIDATION_ERROR', 'Invalid order ID format', 400)

    const { data: order, error } = await createAdminClient()
        .from('orders')
        .select(
            `id, status, payment_status, pickup_number, created_at, restaurant_id,
             restaurant:restaurants(name, tax_rate),
             order_items(id, quantity, unit_price, menu_item:menu_items(name, translations))`
        )
        .eq('id', params.orderId)
        .eq('order_type', 'TAKEAWAY')
        .maybeSingle()

    if (error) return err('INTERNAL_ERROR', 'Failed to load the order', 500)
    if (!order) return err('NOT_FOUND', 'Order not found', 404)

    const response = ok(order)
    response.headers.set('Cache-Control', 'no-store')
    return response
}
