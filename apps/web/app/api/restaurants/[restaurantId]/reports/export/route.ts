import { isLocale } from '@restaurant-qr/shared'
import { loadReport } from '@/lib/services/reportRequest'
import { reportWorkbook } from '@/lib/services/reportWorkbook'

export async function GET(request: Request, { params }: { params: { restaurantId: string } }) {
    // Managers may view reports but not export them (permission matrix)
    const result = await loadReport(request, params.restaurantId, ['restaurant_owner'])
    if ('response' in result) return result.response

    const locale = new URL(request.url).searchParams.get('locale')
    const { from, to } = result.query
    const file = await reportWorkbook(result.report, result.query, isLocale(locale) ? locale : 'en')

    return new Response(new Uint8Array(file), {
        headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="sales-report-${from}-to-${to}.xlsx"`,
            'Cache-Control': 'no-store',
        },
    })
}
