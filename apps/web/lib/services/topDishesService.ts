import type { SupabaseClient } from '@supabase/supabase-js'
import type { ServiceResult } from './restaurantService'
import type { Translations } from '@restaurant-qr/shared'

export interface TopDish {
    menuItemId: string
        name: string
    translations?: Translations
    quantity: number
}

interface OrderItemRow {
    menu_item_id: string
    quantity: number
    menu_item: { name: string; translations?: Translations }
}

const PAGE_SIZE = 1000
export const TOP_DISHES_LIMIT = 10

// Ranks dishes by servings ordered since `since`, ignoring cancelled and refunded
// orders. Reads in pages because the API caps the rows returned by one request.
export async function getTopDishes(
    client: SupabaseClient,
    restaurantId: string,
    since: string
): Promise<ServiceResult<{ dishes: TopDish[] }>> {
    const totals = new Map<string, TopDish>()
    let from = 0

    while (true) {
        const { data, error } = await client
            .from('order_items')
            .select(
                'menu_item_id, quantity, menu_item:menu_items(name, translations), order:orders!inner(restaurant_id, status, payment_status, created_at)'
            )
            .eq('order.restaurant_id', restaurantId)
            .gte('order.created_at', since)
            .neq('order.status', 'CANCELLED')
            // A take-away order nobody paid for was never made
            .or('order_type.eq.DINE_IN,payment_status.eq.PAID', { referencedTable: 'order' })
            .neq('order.payment_status', 'REFUNDED')
            .order('id')
            .range(from, from + PAGE_SIZE - 1)

        if (error) return { error: error.message }

        const rows = data as unknown as OrderItemRow[]
        if (rows.length === 0) break

        for (const row of rows) {
            const dish = totals.get(row.menu_item_id)
            if (dish) {
                dish.quantity += row.quantity
            } else {
                totals.set(row.menu_item_id, {
                    menuItemId: row.menu_item_id,
                    name: row.menu_item.name,
                    ...(row.menu_item.translations?.my && { translations: row.menu_item.translations }),
                    quantity: row.quantity,
                })
            }
        }
        from += rows.length
    }

    const dishes = Array.from(totals.values())
        .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name))
        .slice(0, TOP_DISHES_LIMIT)

    return { dishes }
}
