import { err } from '@restaurant-qr/shared/http/apiResponse'
import { reportQuerySchema, type ReportQuery, type SalesReport } from '@restaurant-qr/shared'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/onboarding/requestContext'
import { getSalesReport } from './reportService'

type LoadedReport = { response: Response } | { report: SalesReport; query: ReportQuery }

/**
 * The checks and the lookup both report routes need. A super admin may read any
 * restaurant; the other roles listed only their own, and only while active.
 */
export async function loadReport(request: Request, restaurantId: string, roles: string[]): Promise<LoadedReport> {
    const supabase = createClient()

    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) return { response: err('UNAUTHORIZED', 'Unauthorized', 401) }

    const { data: profile } = await supabase
        .from('profiles')
        .select('role, restaurant_id, is_active')
        .eq('id', user.id)
        .single()

    const allowed =
        profile?.role === 'super_admin' ||
        (!!profile && roles.includes(profile.role) && profile.restaurant_id === restaurantId && profile.is_active !== false)
    if (!allowed) return { response: err('FORBIDDEN', 'Forbidden', 403) }

    if (!isUuid(restaurantId)) return { response: err('NOT_FOUND', 'Restaurant not found', 404) }

    const query = reportQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!query.success) {
        return { response: err('VALIDATION_ERROR', 'Invalid report period', 400, query.error.flatten()) }
    }

    const result = await getSalesReport(supabase, restaurantId, query.data)
    if ('error' in result) {
        console.error('Sales report failed:', result.error)
        return { response: err('INTERNAL_ERROR', 'Failed to load the report', 500) }
    }

    return { report: result.report, query: query.data }
}
