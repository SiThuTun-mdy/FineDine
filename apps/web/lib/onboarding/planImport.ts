import { randomUUID } from 'crypto'
import {
    MAX_ITEM_PRICE,
    ONBOARDING_LIMITS,
    ONBOARDING_ROLES,
    parseDecimalInput,
    parseIntegerInput,
    type OnboardingChange,
    type OnboardingIssue,
    type OnboardingIssueCode,
    type OnboardingSheet,
} from '@restaurant-qr/shared'
import type { RawRow, RawWorkbook } from './parseWorkbook'
import type { CurrentRestaurant, ImageFile, ImportPayload, Translations } from './types'

export interface PlanContext {
    restaurantId: string
    fileSha256: string
    /** Null when creating a restaurant. */
    current: CurrentRestaurant | null
    images: ImageFile[]
    /** Emails, lower case, that already have an account or an open invitation. */
    takenEmails: Set<string>
    restaurantNames: string[]
}

export interface ImportPlan {
    errors: OnboardingIssue[]
    warnings: OnboardingIssue[]
    changes: OnboardingChange[]
    payload: ImportPayload
}

const IMAGE_NAME = /\.(jpe?g|png|webp)$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const lower = (value: string) => value.trim().toLowerCase()
const yesNo = (value: boolean) => (value ? 'yes' : 'no')
const roleName = (role: string) =>
    Object.entries(ONBOARDING_ROLES).find(([, value]) => value === role)?.[0] ?? role

/** Keeps other languages and replaces the Burmese text. */
function withBurmese(existing: Translations, name: string, description: string): Translations {
    const { my: _replaced, ...rest } = existing
    const my = { ...(name && { name }), ...(description && { description }) }
    return Object.keys(my).length ? { ...rest, my } : rest
}

export function planImport(workbook: RawWorkbook, context: PlanContext): ImportPlan {
    const { current } = context
    const errors: OnboardingIssue[] = []
    const warnings: OnboardingIssue[] = []
    const changes: OnboardingChange[] = []

    const fail = (
        sheet: OnboardingSheet | null,
        row: number | null,
        column: string | null,
        code: OnboardingIssueCode,
        value?: string
    ) => errors.push({ sheet, row, column, code, ...(value !== undefined && { value }) })

    /** Reads one row. A rule is not applied to a value the restaurant already has. */
    function reader(sheet: OnboardingSheet, { row, cells }: RawRow, before: Record<string, string> | null) {
        const get = (column: string) => cells[column] ?? ''
        const unchanged = (column: string) => before !== null && before[column] === get(column)
        const bad = (column: string, code: OnboardingIssueCode) => {
            if (!unchanged(column)) fail(sheet, row, column, code, get(column))
        }

        return {
            text(column: string, max: number, required = false) {
                const value = get(column)
                if (required && !value) bad(column, 'required')
                if (value.length > max) bad(column, 'too_long')
                return value
            },
            whole(column: string, fallback: number, min: number) {
                if (!get(column)) return fallback
                const value = parseIntegerInput(get(column))
                if (value === null || value < min || value > 1_000_000) {
                    bad(column, 'invalid_number')
                    return fallback
                }
                return value
            },
            yes(column: string) {
                const value = lower(get(column))
                if (['', 'yes', 'true'].includes(value)) return true
                if (['no', 'false'].includes(value)) return false
                bad(column, 'invalid_yes_no')
                return true
            },
            image(column: string) {
                const name = get(column)
                if (!name) return null
                if (!IMAGE_NAME.test(name)) bad(column, 'image_type')
                else if (!context.images.some((i) => lower(i.name) === lower(name))) bad(column, 'image_missing')
                return name
            },
            get,
            bad,
        }
    }

    /** Records an added row, or the fields that differ from the existing one. */
    function track(sheet: OnboardingSheet, label: string, before: Record<string, string> | null, after: Record<string, string>) {
        const fields = Object.entries(after)
            .filter(([field, to]) => (before ? (field.endsWith('_file') ? to !== '' : before[field] !== to) : to !== ''))
            .map(([field, to]) => ({ field, from: before?.[field] ?? '', to }))
        if (fields.length) changes.push({ sheet, action: before ? 'change' : 'add', label, fields })
        return fields.length > 0
    }

    /** Matches rows to existing records by the id column. */
    function matcher<T extends { id: string }>(sheet: OnboardingSheet, existing: T[]) {
        const used = new Set<string>()
        return {
            used,
            find(raw: RawRow): T | null {
                const id = raw.cells.id
                if (!id) return null
                const found = existing.find((e) => e.id === id)
                if (!found || used.has(id)) {
                    fail(sheet, raw.row, 'id', found ? 'duplicate' : 'unknown_id', id)
                    return null
                }
                used.add(id)
                return found
            },
        }
    }

    for (const [sheet, max] of [
        ['Categories', ONBOARDING_LIMITS.categories],
        ['MenuItems', ONBOARDING_LIMITS.menuItems],
        ['Tables', ONBOARDING_LIMITS.tables],
        ['Staff', ONBOARDING_LIMITS.staff],
    ] as const) {
        if (workbook.sheets[sheet].length > max) fail(sheet, null, null, 'too_many_rows')
    }

    // ------------------------------------------------------------------ Restaurant
    if (workbook.sheets.Restaurant.length !== 1) fail('Restaurant', null, null, 'one_restaurant_row')

    const info = current?.info
    const infoBefore = info
        ? {
              name: info.name,
              email: info.email,
              phone: info.phone,
              address: info.address,
              description: info.description,
              tax_percent: String(Number((info.taxRate * 100).toFixed(2))),
              default_language: info.defaultLocale,
              logo_file: '',
          }
        : null
    const r = reader('Restaurant', workbook.sheets.Restaurant[0] ?? { row: 2, cells: {} }, infoBefore)

    const email = r.text('email', 200, true)
    if (email && !EMAIL.test(email)) r.bad('email', 'invalid_email')

    let taxPercent = 0
    if (r.get('tax_percent')) {
        const value = parseDecimalInput(r.get('tax_percent'))
        if (value === null || value > 100) r.bad('tax_percent', 'invalid_number')
        else taxPercent = value
    }

    const language = lower(r.get('default_language')) || 'en'
    if (language !== 'en' && language !== 'my') r.bad('default_language', 'invalid_language')

    const restaurant: ImportPayload['restaurant'] = {
        name: r.text('name', 100, true),
        email,
        phone: r.text('phone', 30),
        address: r.text('address', 200),
        description: r.text('description', 500),
        tax_rate: Number((taxPercent / 100).toFixed(4)),
        default_locale: language,
        logo_url: null,
        logo_file: r.image('logo_file'),
    }
    const restaurantChanged = track('Restaurant', restaurant.name, infoBefore, {
        name: restaurant.name,
        email: restaurant.email,
        phone: restaurant.phone,
        address: restaurant.address,
        description: restaurant.description,
        tax_percent: String(taxPercent),
        default_language: language,
        logo_file: restaurant.logo_file ?? '',
    })

    if (!current && context.restaurantNames.some((n) => lower(n) === lower(restaurant.name))) {
        warnings.push({ sheet: 'Restaurant', row: 2, column: 'name', code: 'name_in_use', value: restaurant.name })
    }

    const needsBurmese = language === 'my'

    // ------------------------------------------------------------------ Categories
    const categories: ImportPayload['categories'] = []
    const categoryMatch = matcher('Categories', current?.categories ?? [])
    /** Every category as it will be after the import. */
    const allCategories: { id: string; name: string; nameMy: string; row: number | null; fresh: boolean }[] = []

    for (const raw of workbook.sheets.Categories) {
        const old = categoryMatch.find(raw)
        const before = old && {
            name: old.name,
            name_my: old.translations.my?.name ?? '',
            sort_order: String(old.sortOrder),
            active: yesNo(old.isActive),
        }
        const c = reader('Categories', raw, before)
        const name = c.text('name', 50, true)
        const nameMy = c.text('name_my', 100)
        const sortOrder = c.whole('sort_order', 0, 0)
        const active = c.yes('active')
        const id = old?.id ?? randomUUID()

        const changed = track('Categories', name, before, {
            name,
            name_my: nameMy,
            sort_order: String(sortOrder),
            active: yesNo(active),
        })
        if (changed) {
            categories.push({
                id,
                is_new: !old,
                name,
                translations: withBurmese(old?.translations ?? {}, nameMy, old?.translations.my?.description ?? ''),
                sort_order: sortOrder,
                is_active: active,
            })
        }
        allCategories.push({ id, name, nameMy, row: raw.row, fresh: !old || lower(old.name) !== lower(name) })
    }
    for (const old of current?.categories ?? []) {
        if (!categoryMatch.used.has(old.id)) {
            allCategories.push({ id: old.id, name: old.name, nameMy: old.translations.my?.name ?? '', row: null, fresh: false })
        }
    }

    for (const category of allCategories) {
        const clash = allCategories.some((o) => o !== category && lower(o.name) === lower(category.name))
        if (clash && category.fresh && category.row) {
            fail('Categories', category.row, 'name', current ? 'already_exists' : 'duplicate', category.name)
        }
        if (needsBurmese && !category.nameMy) fail('Categories', category.row, 'name_my', 'burmese_required', category.name)
    }

    // ------------------------------------------------------------------ Menu items
    const items: ImportPayload['items'] = []
    const itemMatch = matcher('MenuItems', current?.items ?? [])
    const allItems: { categoryId: string; name: string; nameMy: string; row: number | null; fresh: boolean }[] = []

    for (const raw of workbook.sheets.MenuItems) {
        const old = itemMatch.find(raw)
        const before = old && {
            category: current!.categories.find((c) => c.id === old.categoryId)?.name ?? '',
            name: old.name,
            name_my: old.translations.my?.name ?? '',
            price: String(old.price),
            description: old.description,
            description_my: old.translations.my?.description ?? '',
            available: yesNo(old.isAvailable),
            sort_order: String(old.sortOrder),
            image_file: '',
        }
        const c = reader('MenuItems', raw, before)

        const categoryName = c.text('category', 50, true)
        // An unchanged name keeps the item's own category, even if the category was renamed
        const category =
            old && before!.category === categoryName
                ? allCategories.find((x) => x.id === old.categoryId)
                : allCategories.find((x) => lower(x.name) === lower(categoryName))
        if (categoryName && !category) c.bad('category', 'unknown_category')

        const name = c.text('name', 100, true)
        const nameMy = c.text('name_my', 200)
        const price = parseDecimalInput(c.get('price'))
        if (!c.get('price')) c.bad('price', 'required')
        else if (price === null) c.bad('price', 'invalid_number')
        else if (price <= 0 || price > MAX_ITEM_PRICE) c.bad('price', 'price_range')

        const description = c.text('description', 500)
        const descriptionMy = c.text('description_my', 1000)
        const available = c.yes('available')
        const sortOrder = c.whole('sort_order', 0, 0)
        const imageFile = c.image('image_file')

        const changed = track('MenuItems', name, before, {
            category: category && old && category.id === old.categoryId ? before!.category : (category?.name ?? categoryName),
            name,
            name_my: nameMy,
            price: String(price ?? ''),
            description,
            description_my: descriptionMy,
            available: yesNo(available),
            sort_order: String(sortOrder),
            image_file: imageFile ?? '',
        })
        if (changed && category) {
            items.push({
                id: old?.id ?? randomUUID(),
                is_new: !old,
                category_id: category.id,
                name,
                translations: withBurmese(old?.translations ?? {}, nameMy, descriptionMy),
                price: price ?? 0,
                description,
                is_available: available,
                sort_order: sortOrder,
                image_url: null,
                image_file: imageFile,
            })
        }
        if (category) {
            const fresh = !old || lower(old.name) !== lower(name) || old.categoryId !== category.id
            allItems.push({ categoryId: category.id, name, nameMy, row: raw.row, fresh })
        }
    }
    for (const old of current?.items ?? []) {
        if (!itemMatch.used.has(old.id)) {
            allItems.push({ categoryId: old.categoryId, name: old.name, nameMy: old.translations.my?.name ?? '', row: null, fresh: false })
        }
    }

    for (const item of allItems) {
        const clash = allItems.some(
            (o) => o !== item && o.categoryId === item.categoryId && lower(o.name) === lower(item.name)
        )
        if (clash && item.fresh && item.row) {
            fail('MenuItems', item.row, 'name', current ? 'already_exists' : 'duplicate', item.name)
        }
        if (needsBurmese && !item.nameMy) fail('MenuItems', item.row, 'name_my', 'burmese_required', item.name)
    }

    // ------------------------------------------------------------------ Tables
    const tables: ImportPayload['tables'] = []
    const tableMatch = matcher('Tables', current?.tables ?? [])
    const numbers = new Set((current?.tables ?? []).map((t) => t.tableNumber))
    const seenNumbers = new Set<number>()

    for (const raw of workbook.sheets.Tables) {
        const old = tableMatch.find(raw)
        const before = old && {
            table_number: String(old.tableNumber),
            name: old.name,
            capacity: String(old.capacity),
            active: yesNo(old.isActive),
        }
        const c = reader('Tables', raw, before)
        const tableNumber = c.whole('table_number', 0, 1)
        if (!c.get('table_number')) c.bad('table_number', 'required')
        const name = c.text('name', 50)
        const capacity = c.whole('capacity', 4, 1)
        const active = c.yes('active')

        if (old && tableNumber !== old.tableNumber) {
            fail('Tables', raw.row, 'table_number', 'table_number_locked', c.get('table_number'))
        } else if (tableNumber) {
            if (seenNumbers.has(tableNumber)) fail('Tables', raw.row, 'table_number', 'duplicate', String(tableNumber))
            else if (!old && numbers.has(tableNumber)) fail('Tables', raw.row, 'table_number', 'already_exists', String(tableNumber))
            seenNumbers.add(tableNumber)
        }

        const changed = track('Tables', String(tableNumber), before, {
            table_number: String(tableNumber),
            name,
            capacity: String(capacity),
            active: yesNo(active),
        })
        if (changed) {
            tables.push({ id: old?.id ?? randomUUID(), is_new: !old, table_number: tableNumber, name, capacity, is_active: active })
        }
    }
    if (!current && workbook.sheets.Tables.length === 0) fail('Tables', null, null, 'table_required')

    // ------------------------------------------------------------------ Staff
    const staff: ImportPayload['staff'] = []
    const invites: ImportPayload['invites'] = []
    const staffMatch = matcher('Staff', current?.staff ?? [])
    const seenEmails = new Set<string>()
    const roles: string[] = []

    for (const raw of workbook.sheets.Staff) {
        const old = staffMatch.find(raw)
        const before = old && {
            email: old.email,
            full_name: old.fullName,
            role: roleName(old.role),
            phone: old.phone,
        }
        const c = reader('Staff', raw, before)
        const address = lower(c.text('email', 200, true))
        const fullName = c.text('full_name', 100, true)
        const phone = c.text('phone', 20)
        const roleText = lower(c.get('role'))
        const role = ONBOARDING_ROLES[roleText as keyof typeof ONBOARDING_ROLES]

        if (old) {
            if (address !== lower(old.email)) fail('Staff', raw.row, 'email', 'email_locked', c.get('email'))
            if (roleText !== before!.role) fail('Staff', raw.row, 'role', 'role_locked', c.get('role'))
            roles.push(old.role)
            if (track('Staff', old.email, { full_name: old.fullName, phone: old.phone }, { full_name: fullName, phone })) {
                staff.push({ id: old.id, full_name: fullName, phone })
            }
            continue
        }

        if (address && !EMAIL.test(address)) c.bad('email', 'invalid_email')
        if (!role) fail('Staff', raw.row, 'role', 'invalid_role', c.get('role'))
        else roles.push(role)

        if (address) {
            if (seenEmails.has(address)) fail('Staff', raw.row, 'email', 'duplicate', address)
            else if (context.takenEmails.has(address)) fail('Staff', raw.row, 'email', 'email_in_use', address)
            seenEmails.add(address)
        }

        track('Staff', address, null, { email: address, full_name: fullName, role: roleText, phone })
        if (role) invites.push({ email: address, role, full_name: fullName, phone })
    }

    if (!current && !roles.includes('restaurant_owner')) fail('Staff', null, 'role', 'owner_required')
    const everyRole = [...roles, ...(current?.staff ?? []).map((s) => s.role)]
    for (const [role, code] of [['cashier', 'no_cashier'], ['waiter', 'no_waiter'], ['kitchen_staff', 'no_kitchen']] as const) {
        if (!everyRole.includes(role)) warnings.push({ sheet: 'Staff', row: null, column: 'role', code })
    }

    // ------------------------------------------------------------------ Images
    const referenced = new Set(
        [restaurant.logo_file, ...workbook.sheets.MenuItems.map((i) => i.cells.image_file)]
            .filter(Boolean)
            .map((name) => lower(name as string))
    )
    const selected = new Set<string>()
    for (const image of context.images) {
        const key = lower(image.name)
        if (selected.has(key)) fail(null, null, null, 'image_name_clash', image.name)
        selected.add(key)
        if (!referenced.has(key)) {
            warnings.push({ sheet: null, row: null, column: null, code: 'image_unused', value: image.name })
        } else if (image.size > ONBOARDING_LIMITS.imageBytes) {
            fail(null, null, null, 'image_too_large', image.name)
        }
    }

    return {
        errors,
        warnings,
        changes,
        payload: {
            mode: current ? 'update' : 'create',
            restaurant_id: context.restaurantId,
            version: current?.version ?? null,
            file_sha256: context.fileSha256,
            counts: {
                categories: categories.length,
                menuItems: items.length,
                tables: tables.length,
                staff: staff.length,
                invitations: invites.length,
                restaurant: restaurantChanged ? 1 : 0,
            },
            changes,
            restaurant,
            categories,
            items,
            tables,
            staff,
            invites,
        },
    }
}
