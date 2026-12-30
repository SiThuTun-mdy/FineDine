import type { Translations } from '@restaurant-qr/shared'

export interface MenuItem {
    id: string
    name: string
    translations?: Translations
    description: string
    price: number
    image_url: string | null
    is_available: boolean
    is_sold_out: boolean
    special_date: string | null
}

export interface Category {
    id: string
    name: string
    translations?: Translations
    sort_order: number
    items: MenuItem[]
}

export interface CartItem {
    menuItem: MenuItem
    quantity: number
    special_instructions: string
}
