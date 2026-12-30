import type { SupabaseClient } from '@supabase/supabase-js'
import type { ReportQuery, SalesReport } from '@restaurant-qr/shared'
import type { ServiceResult } from './restaurantService'

/** The figures are added up in the database, see get_sales_report(). */
export async function getSalesReport(
    client: SupabaseClient,
    restaurantId: string,
    { from, to, group }: ReportQuery
): Promise<ServiceResult<{ report: SalesReport }>> {
    const { data, error } = await client.rpc('get_sales_report', {
        p_restaurant_id: restaurantId,
        p_from: from,
        p_to: to,
        p_group: group,
    })

    if (error) return { error: error.message }

    return { report: data as SalesReport }
}
