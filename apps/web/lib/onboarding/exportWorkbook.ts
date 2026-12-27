import writeXlsxFile from 'write-excel-file/universal'
import { ONBOARDING_ROLES, ONBOARDING_SHEETS, type OnboardingSheet } from '@restaurant-qr/shared'
import type { CurrentRestaurant } from './types'

type Value = string | number | null

const yesNo = (value: boolean) => (value ? 'yes' : 'no')

/** The restaurant's current data as a workbook that can be edited and uploaded again. */
export async function exportWorkbook(current: CurrentRestaurant): Promise<Buffer> {
    const category = new Map(current.categories.map((c) => [c.id, c.name]))
    const role = new Map(Object.entries(ONBOARDING_ROLES).map(([name, value]) => [value as string, name]))
    const { info } = current

    const records: Record<OnboardingSheet, Record<string, Value>[]> = {
        Restaurant: [
            {
                name: info.name,
                email: info.email,
                phone: info.phone,
                address: info.address,
                description: info.description,
                tax_percent: Number((info.taxRate * 100).toFixed(2)),
                default_language: info.defaultLocale,
                logo_file: '',
                id: current.id,
            },
        ],
        Categories: current.categories.map((c) => ({
            name: c.name,
            name_my: c.translations.my?.name ?? '',
            sort_order: c.sortOrder,
            active: yesNo(c.isActive),
            id: c.id,
        })),
        MenuItems: current.items.map((i) => ({
            category: category.get(i.categoryId) ?? '',
            name: i.name,
            name_my: i.translations.my?.name ?? '',
            price: i.price,
            description: i.description,
            description_my: i.translations.my?.description ?? '',
            available: yesNo(i.isAvailable),
            sort_order: i.sortOrder,
            image_file: '',
            id: i.id,
        })),
        Tables: current.tables.map((t) => ({
            table_number: t.tableNumber,
            name: t.name,
            capacity: t.capacity,
            active: yesNo(t.isActive),
            id: t.id,
        })),
        Staff: current.staff.map((s) => ({
            email: s.email,
            full_name: s.fullName,
            role: role.get(s.role) ?? s.role,
            phone: s.phone,
            id: s.id,
        })),
    }

    // Text cells are written as text, so a value starting with "=" is never a formula
    const cell = (value: Value) =>
        value === null || value === ''
            ? null
            : typeof value === 'number'
              ? { value, type: Number }
              : { value, type: String }

    const sheets = (Object.keys(ONBOARDING_SHEETS) as OnboardingSheet[]).map((sheet) => {
        const columns = [...ONBOARDING_SHEETS[sheet], 'id']
        return {
            sheet: sheet as string,
            data: [
                columns.map((value) => ({ value, type: String, fontWeight: 'bold' as const })),
                ...records[sheet].map((record) => columns.map((column) => cell(record[column]))),
            ],
            columns: columns.map((column) => ({ width: column.startsWith('description') ? 40 : 20 })),
        }
    })
    sheets.push({
        sheet: 'Meta',
        data: [
            [cell('restaurant_id'), cell(current.id)],
            [cell('version'), cell(current.version)],
        ] as never,
        columns: [{ width: 20 }, { width: 40 }],
    })

    const blob = await writeXlsxFile(sheets as never).toBlob()
    return Buffer.from(await blob.arrayBuffer())
}
