export const SPECIALS_CATEGORY_ID = 'todays-specials'

// The calendar date in the viewer's local time, as stored in menu_items.special_date
export function toLocalDate(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${date.getFullYear()}-${month}-${day}`
}

interface Category<Item> {
    id: string
    name: string
    sort_order: number
    items: Item[]
}

// Puts today's specials in their own section at the top of the menu. Each item
// also stays in its usual category.
export function withTodaysSpecials<Item extends { special_date?: string | null }>(
    categories: Category<Item>[],
    today: string
): Category<Item>[] {
    const items = categories.flatMap((category) =>
        category.items.filter((item) => item.special_date === today)
    )
    if (items.length === 0) return categories

    return [{ id: SPECIALS_CATEGORY_ID, name: "Today's Special", sort_order: -1, items }, ...categories]
}
