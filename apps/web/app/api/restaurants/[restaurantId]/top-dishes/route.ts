import { ok, err } from '@restaurant-qr/shared/http/apiResponse'
import { topDishesQuerySchema } from '@restaurant-qr/shared'
import { createClient } from '@/lib/supabase/server'
import { getTopDishes } from '@/lib/services/topDishesService'

export async function GET(
    request: Request,
    { params }: { params: { restaurantId: string } }
) {
    const supabase = createClient()

    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) return err('UNAUTHORIZED', 'Unauthorized', 401)

    const { data: profile } = await supabase
        .from('profiles')
        .select('role, restaurant_id')
        .eq('id', user.id)
        .single()

    // Manager only, and only for their own restaurant
    if (profile?.role !== 'manager' || profile.restaurant_id !== params.restaurantId) {
        return err('FORBIDDEN', 'Forbidden', 403)
    }

    const query = topDishesQuerySchema.safeParse(
        Object.fromEntries(new URL(request.url).searchParams)
    )
    if (!query.success) {
        return err('VALIDATION_ERROR', 'Invalid period', 400, query.error.flatten())
    }

    const [week, month] = await Promise.all([
        getTopDishes(supabase, params.restaurantId, query.data.weekStart),
        getTopDishes(supabase, params.restaurantId, query.data.monthStart),
    ])

    if ('error' in week) return err('INTERNAL_ERROR', week.error, 500)
    if ('error' in month) return err('INTERNAL_ERROR', month.error, 500)

    return ok({ week: week.dishes, month: month.dishes })
}
