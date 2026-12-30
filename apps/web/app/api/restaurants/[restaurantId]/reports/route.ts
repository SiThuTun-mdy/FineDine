import { ok } from '@restaurant-qr/shared/http/apiResponse'
import { loadReport } from '@/lib/services/reportRequest'

export async function GET(request: Request, { params }: { params: { restaurantId: string } }) {
    const result = await loadReport(request, params.restaurantId, ['restaurant_owner', 'manager'])
    if ('response' in result) return result.response

    return ok(result.report)
}
