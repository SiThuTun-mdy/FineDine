import { err } from '@restaurant-qr/shared/http/apiResponse'
import { ONBOARDING_LIMITS } from '@restaurant-qr/shared'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ImportRequest, UploadedImage } from './importRestaurant'

/** The signed-in super admin, or the response to return instead. */
export async function requireSuperAdmin() {
    const supabase = createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) return { response: err('UNAUTHORIZED', 'Unauthorized', 401) }

    const { data: profile } = await supabase.from('profiles').select('role, is_active').eq('id', user.id).single()

    if (!profile || profile.role !== 'super_admin' || !profile.is_active) {
        return { response: err('FORBIDDEN', 'Forbidden', 403) }
    }

    return { userId: user.id, admin: createAdminClient() }
}

export const isUuid = (value: unknown): value is string =>
    typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)

function parseList<T>(value: FormDataEntryValue | null, valid: (item: any) => boolean): T[] | null {
    if (value === null) return []
    if (typeof value !== 'string') return null
    try {
        const list = JSON.parse(value)
        return Array.isArray(list) && list.length <= ONBOARDING_LIMITS.menuItems + 1 && list.every(valid) ? list : null
    } catch {
        return null
    }
}

/** The fields shared by preview and commit. */
export async function readImportForm(request: Request) {
    const form = await request.formData().catch(() => null)
    const file = form?.get('file')
    const restaurantId = form?.get('restaurantId') || null
    const images = parseList<ImportRequest['images'][number]>(
        form?.get('images') ?? null,
        (i) => typeof i?.name === 'string' && typeof i?.size === 'number'
    )
    const uploaded = parseList<UploadedImage>(
        form?.get('uploaded') ?? null,
        (u) => typeof u?.name === 'string' && typeof u?.path === 'string'
    )

    if (!(file instanceof Blob) || !images || !uploaded || (restaurantId !== null && !isUuid(restaurantId))) return null

    // Refuse an oversized file before reading it
    if (file.size > ONBOARDING_LIMITS.fileBytes) return null

    return {
        form: form!,
        uploaded,
        importRequest: { file: Buffer.from(await file.arrayBuffer()), restaurantId, images } as ImportRequest,
    }
}
