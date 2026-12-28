import type { SupabaseClient } from '@supabase/supabase-js'
import type { CurrentRestaurant } from './types'

async function rows<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
    const { data, error } = await query
    if (error) throw new Error(error.message)
    return (data ?? []) as T[]
}

/** Everything an export contains. `adminClient` must be the service role. */
export async function loadRestaurant(adminClient: SupabaseClient, id: string): Promise<CurrentRestaurant | null> {
    // Read the version first: a change made while loading then shows up as stale, not as lost
    const { data: version, error } = await adminClient.rpc('restaurant_data_version', { p_restaurant_id: id })
    if (error) throw new Error(error.message)

    const [info] = await rows<Record<string, any>>(adminClient.from('restaurants').select('*').eq('id', id))
    if (!info) return null

    const [categories, items, tables, profiles, invites] = await Promise.all([
        rows<Record<string, any>>(adminClient.from('categories').select('*').eq('restaurant_id', id).order('sort_order').order('name')),
        rows<Record<string, any>>(adminClient.from('menu_items').select('*').eq('restaurant_id', id).order('sort_order').order('name')),
        rows<Record<string, any>>(adminClient.from('tables').select('*').eq('restaurant_id', id).order('table_number')),
        rows<Record<string, any>>(adminClient.from('profiles').select('*').eq('restaurant_id', id).order('email')),
        rows<Record<string, any>>(
            adminClient.from('invites').select('*').eq('restaurant_id', id).in('status', ['pending', 'pending_approval']).order('email')
        ),
    ])

    const person = (p: Record<string, any>) => ({
        id: p.id,
        email: p.email,
        fullName: p.full_name ?? '',
        phone: p.phone ?? '',
        role: p.role,
    })
    const staff = profiles.filter((p) => p.role !== 'customer' && p.role !== 'super_admin').map(person)
    const known = new Set(staff.map((s) => s.email.toLowerCase()))

    return {
        id,
        version: version as string,
        info: {
            name: info.name,
            email: info.email,
            phone: info.phone,
            address: info.address,
            description: info.description,
            taxRate: Number(info.tax_rate),
            defaultLocale: info.default_locale,
            logoUrl: info.logo_url,
        },
        categories: categories.map((c) => ({
            id: c.id,
            name: c.name,
            translations: c.translations,
            sortOrder: c.sort_order,
            isActive: c.is_active,
        })),
        items: items.map((i) => ({
            id: i.id,
            categoryId: i.category_id,
            name: i.name,
            translations: i.translations,
            price: Number(i.price),
            description: i.description,
            isAvailable: i.is_available,
            sortOrder: i.sort_order,
            imageUrl: i.image_url,
        })),
        tables: tables.map((t) => ({
            id: t.id,
            tableNumber: t.table_number,
            name: t.name ?? '',
            capacity: t.capacity,
            isActive: t.is_active,
        })),
        staff: [...staff, ...invites.filter((i) => !known.has(i.email.toLowerCase())).map(person)],
    }
}
