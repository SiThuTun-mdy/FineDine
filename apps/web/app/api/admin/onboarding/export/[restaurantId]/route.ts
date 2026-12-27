import { err } from '@restaurant-qr/shared/http/apiResponse'
import { loadRestaurant } from '@/lib/onboarding/currentData'
import { exportWorkbook } from '@/lib/onboarding/exportWorkbook'
import { isUuid, requireSuperAdmin } from '@/lib/onboarding/requestContext'

export async function GET(_request: Request, { params }: { params: { restaurantId: string } }) {
    const auth = await requireSuperAdmin()
    if ('response' in auth) return auth.response

    if (!isUuid(params.restaurantId)) return err('NOT_FOUND', 'Restaurant not found', 404)

    try {
        const current = await loadRestaurant(auth.admin, params.restaurantId)
        if (!current) return err('NOT_FOUND', 'Restaurant not found', 404)

        return new Response(new Uint8Array(await exportWorkbook(current)), {
            headers: {
                'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition': `attachment; filename="restaurant-${current.id}.xlsx"`,
                'Cache-Control': 'no-store',
            },
        })
    } catch (caught) {
        console.error('Onboarding export failed:', caught)
        return err('INTERNAL_ERROR', 'Failed to export the restaurant', 500)
    }
}
