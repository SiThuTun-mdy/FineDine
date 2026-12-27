import { ok, err } from '@restaurant-qr/shared/http/apiResponse'
import { commitImport } from '@/lib/onboarding/importRestaurant'
import { isUuid, readImportForm, requireSuperAdmin } from '@/lib/onboarding/requestContext'

export async function POST(request: Request) {
    const auth = await requireSuperAdmin()
    if ('response' in auth) return auth.response

    const input = await readImportForm(request)
    const sha256 = input?.form.get('sha256')
    const newId = input?.form.get('newRestaurantId')
    if (!input || typeof sha256 !== 'string' || !isUuid(newId)) return err('VALIDATION_ERROR', 'Invalid input', 400)

    try {
        const result = await commitImport(
            auth.admin,
            auth.userId,
            input.importRequest,
            { sha256, restaurantId: newId },
            input.uploaded
        )

        return 'errors' in result
            ? err('VALIDATION_ERROR', 'The file cannot be imported', 400, result.errors)
            : ok(result, 201)
    } catch (caught) {
        console.error('Onboarding import failed:', caught)
        return err('INTERNAL_ERROR', 'Failed to import the file', 500)
    }
}
