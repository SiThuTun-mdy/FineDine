export type Translations = Record<string, { name?: string; description?: string }>

export interface CurrentRestaurant {
    id: string
    version: string
    info: {
        name: string
        email: string
        phone: string
        address: string
        description: string
        taxRate: number
        defaultLocale: string
        logoUrl: string | null
    }
    categories: { id: string; name: string; translations: Translations; sortOrder: number; isActive: boolean }[]
    items: {
        id: string
        categoryId: string
        name: string
        translations: Translations
        price: number
        description: string
        isAvailable: boolean
        sortOrder: number
        imageUrl: string | null
    }[]
    tables: { id: string; tableNumber: number; name: string; capacity: number; isActive: boolean }[]
    /** Staff accounts and open invitations. */
    staff: { id: string; email: string; fullName: string; phone: string; role: string }[]
}

export interface ImageFile {
    name: string
    size: number
}

/** Argument of the import_restaurant database function. */
export interface ImportPayload {
    mode: 'create' | 'update'
    restaurant_id: string
    version: string | null
    file_sha256: string
    counts: Record<string, number>
    changes: unknown[]
    restaurant: {
        name: string
        email: string
        phone: string
        address: string
        description: string
        tax_rate: number
        default_locale: string
        logo_url: string | null
        logo_file: string | null
    }
    categories: {
        id: string
        is_new: boolean
        name: string
        translations: Translations
        sort_order: number
        is_active: boolean
    }[]
    items: {
        id: string
        is_new: boolean
        category_id: string
        name: string
        translations: Translations
        price: number
        description: string
        is_available: boolean
        sort_order: number
        image_url: string | null
        image_file: string | null
    }[]
    tables: { id: string; is_new: boolean; table_number: number; name: string; capacity: number; is_active: boolean }[]
    staff: { id: string; full_name: string; phone: string }[]
    invites: { email: string; role: string; full_name: string; phone: string }[]
}
