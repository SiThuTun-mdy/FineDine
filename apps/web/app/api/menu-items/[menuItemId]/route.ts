import { ok, err } from '@restaurant-qr/shared/http/apiResponse'
import { menuItemDetailsSchema, specialDateSchema } from '@restaurant-qr/shared'
import { createClient } from '@/lib/supabase/server'
import {
    deleteMenuItem,
    updateMenuItem,
    CATEGORY_MISMATCH,
    MENU_ITEM_NOT_FOUND,
} from '@/lib/services/menuService'

const ALLOWED_ROLES = ['restaurant_owner', 'manager', 'super_admin']
const DETAIL_ROLES = ['restaurant_owner', 'super_admin']
const DETAIL_FIELDS = ['name', 'description', 'price', 'category_id'] as const
// Managers may change these; translations are menu text they are allowed to maintain
const STATUS_FIELDS = ['is_available', 'is_sold_out', 'image_url', 'special_date', 'translations'] as const

export async function PUT(
    request: Request,
    { params }: { params: { menuItemId: string } }
) {
    const supabase = createClient()

    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) return err('UNAUTHORIZED', 'Unauthorized', 401)

    const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    if (!profile || !ALLOWED_ROLES.includes(profile.role)) {
        return err('FORBIDDEN', 'Forbidden', 403)
    }

    const body = await request.json().catch(() => null)

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return err('VALIDATION_ERROR', 'Invalid request body', 400)
    }

    const filtered: Record<string, unknown> = {}
    for (const key of [...STATUS_FIELDS, ...DETAIL_FIELDS]) {
        if (key in body) {
            filtered[key] = body[key]
        }
    }

    if (Object.keys(filtered).length === 0) {
        const allowed = [...STATUS_FIELDS, ...DETAIL_FIELDS].join(', ')
        return err('VALIDATION_ERROR', `No valid fields to update (allowed: ${allowed})`, 400)
    }

    const editsDetails = DETAIL_FIELDS.some((key) => key in filtered)

    if (editsDetails && !DETAIL_ROLES.includes(profile.role)) {
        return err('FORBIDDEN', 'Only the restaurant owner can edit item details', 403)
    }

    if ('special_date' in filtered && !specialDateSchema.safeParse(filtered.special_date).success) {
        return err('VALIDATION_ERROR', 'special_date must be a YYYY-MM-DD date or null', 400)
    }

    if ('is_sold_out' in filtered && typeof filtered.is_sold_out !== 'boolean') {
        return err('VALIDATION_ERROR', 'is_sold_out must be true or false', 400)
    }

    const details = menuItemDetailsSchema.safeParse(filtered)

    if (!details.success) {
        return err('VALIDATION_ERROR', 'Invalid input', 400, details.error.flatten())
    }

    const result = await updateMenuItem(supabase, params.menuItemId, { ...filtered, ...details.data })

    if ('error' in result) {
        if (result.error === MENU_ITEM_NOT_FOUND) return err('NOT_FOUND', result.error, 404)
        if (result.error === CATEGORY_MISMATCH) return err('VALIDATION_ERROR', result.error, 400)
        return err('INTERNAL_ERROR', result.error, 500)
    }

    return ok(result, 200)
}

export async function DELETE(
    _request: Request,
    { params }: { params: { menuItemId: string } }
) {
    const supabase = createClient()

    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) return err('UNAUTHORIZED', 'Unauthorized', 401)

    const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    if (!profile || !ALLOWED_ROLES.includes(profile.role)) {
        return err('FORBIDDEN', 'Forbidden', 403)
    }

    const result = await deleteMenuItem(supabase, params.menuItemId)

    if ('error' in result) {
        return err('CONFLICT', result.error, 422)
    }

    return ok(result, 200)
}
