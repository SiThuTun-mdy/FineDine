import { ok, err } from '@restaurant-qr/shared/http/apiResponse'
import { previewImport } from '@/lib/onboarding/importRestaurant'
import { readImportForm, requireSuperAdmin } from '@/lib/onboarding/requestContext'

export async function POST(request: Request) {
    const auth = await requireSuperAdmin()
    if ('response' in auth) return auth.response

    const input = await readImportForm(request)
    if (!input) return err('VALIDATION_ERROR', 'Invalid input', 400)

    try {
        return ok(await previewImport(auth.admin, input.importRequest))
    } catch (caught) {
        console.error('Onboarding preview failed:', caught)
        return err('INTERNAL_ERROR', 'Failed to check the file', 500)
    }
}
