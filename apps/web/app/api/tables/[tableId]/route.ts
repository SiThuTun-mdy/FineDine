import { ok, err } from '@restaurant-qr/shared/http/apiResponse'
import { createClient } from '@/lib/supabase/server'
import { deleteTable, setTableActive } from '@/lib/services/tableService'
import { tableActiveSchema } from '@restaurant-qr/shared'

const ALLOWED_ROLES = ['restaurant_owner', 'super_admin']

export async function DELETE(
    _request: Request,
    { params }: { params: { tableId: string } }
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

    const result = await deleteTable(supabase, params.tableId)

    if ('error' in result) {
        return err('CONFLICT', result.error, 422)
    }

    return ok(result, 200)
}

export async function PATCH(request: Request, { params }: { params: { tableId: string } }) {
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

    if (!profile || !ALLOWED_ROLES.includes(profile.role)) {
        return err('FORBIDDEN', 'Forbidden', 403)
    }

    const body = tableActiveSchema.safeParse(await request.json().catch(() => null))
    if (!body.success) return err('VALIDATION_ERROR', 'Invalid request body', 400)

    if (profile.role !== 'super_admin') {
        const { data: table } = await supabase.from('tables').select('restaurant_id').eq('id', params.tableId).single()
        if (!table || table.restaurant_id !== profile.restaurant_id) return err('FORBIDDEN', 'Forbidden', 403)
    }

    const result = await setTableActive(supabase, params.tableId, body.data.is_active)
    if ('error' in result) return err('CONFLICT', result.error, 422)

    return ok(result, 200)
}
