import { readFileSync } from 'fs'
import path from 'path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import writeXlsxFile from 'write-excel-file/universal'
import { ONBOARDING_SHEETS, type OnboardingSheet } from '@restaurant-qr/shared'
import { exportWorkbook } from '../../apps/web/lib/onboarding/exportWorkbook'
import { parseWorkbook, type RawWorkbook } from '../../apps/web/lib/onboarding/parseWorkbook'
import { planImport, type PlanContext } from '../../apps/web/lib/onboarding/planImport'
import type { CurrentRestaurant } from '../../apps/web/lib/onboarding/types'

const root = path.resolve(__dirname, '../..')
const template = readFileSync(path.join(root, 'apps/web/public/templates/restaurant-onboarding-template.xlsx'))
const teaShop = readFileSync(path.join(root, 'docs/samples/burmese-tea-shop-onboarding.xlsx'))

const context = (over: Partial<PlanContext> = {}): PlanContext => ({
    restaurantId: '11111111-1111-4111-8111-111111111111',
    fileSha256: 'abc',
    current: null,
    images: [],
    takenEmails: new Set(),
    restaurantNames: [],
    ...over,
})

async function read(file: Buffer): Promise<RawWorkbook> {
    const { workbook, issues } = await parseWorkbook(file)
    expect(issues).toEqual([])
    return workbook!
}

/** The tea shop, with a change applied to its rows. */
async function plan(change: (w: RawWorkbook) => void, over: Partial<PlanContext> = {}) {
    const workbook = await read(teaShop)
    change(workbook)
    return planImport(workbook, context(over))
}

const codes = (issues: { code: string }[]) => issues.map((i) => i.code)

describe('the workbooks in the repository', () => {
    it('the blank template has every sheet and column', async () => {
        const workbook = await read(template)
        expect(Object.values(workbook.sheets).flat()).toEqual([])
    })

    it('the tea shop example imports without errors or warnings', async () => {
        const result = planImport(await read(teaShop), context())

        expect(result.errors).toEqual([])
        expect(result.warnings).toEqual([])
        expect(result.payload.counts).toMatchObject({ categories: 7, menuItems: 29, tables: 12, invitations: 6 })
        expect(result.payload.restaurant).toMatchObject({ default_locale: 'my', tax_rate: 0.05 })
        expect(result.payload.items[0].translations.my?.name).toBe('ချိုစိမ့် လက်ဖက်ရည်')
    })
})

describe('workbook rules', () => {
    const item = (w: RawWorkbook) => w.sheets.MenuItems[0].cells

    it.each([
        ['100000', []],
        ['၁၀၀,၀၀၀', []],
        ['100000.01', ['price_range']],
        ['0', ['price_range']],
        ['1.234', ['invalid_number']],
        ['free', ['invalid_number']],
        ['', ['required']],
    ])('price %s', async (price, expected) => {
        const result = await plan((w) => (item(w).price = price))
        expect(codes(result.errors)).toEqual(expected)
    })

    it('reports every problem at once, with its sheet, row and column', async () => {
        const result = await plan((w) => {
            item(w).category = 'Nothing'
            item(w).name_my = ''
            w.sheets.Staff[1].cells.role = 'boss'
            w.sheets.Tables[1].cells.table_number = '1'
        })

        expect(result.errors).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ sheet: 'MenuItems', row: 2, column: 'category', code: 'unknown_category' }),
                expect.objectContaining({ sheet: 'Staff', row: 3, column: 'role', code: 'invalid_role' }),
                expect.objectContaining({ sheet: 'Tables', row: 3, column: 'table_number', code: 'duplicate' }),
            ])
        )
    })

    it('requires Burmese names only when Burmese is the default language', async () => {
        const blank = (w: RawWorkbook) => w.sheets.Categories.forEach((c) => (c.cells.name_my = ''))

        expect(codes((await plan(blank)).errors)).toEqual(Array(7).fill('burmese_required'))
        const english = await plan((w) => {
            blank(w)
            w.sheets.Restaurant[0].cells.default_language = 'en'
        })
        expect(english.errors).toEqual([])
    })

    it('requires an owner and a table, and refuses emails in use', async () => {
        const result = await plan(
            (w) => {
                w.sheets.Staff = w.sheets.Staff.slice(1)
                w.sheets.Tables = []
            },
            { takenEmails: new Set(['manager@teashop.example.com']) }
        )

        expect(codes(result.errors).sort()).toEqual(['email_in_use', 'owner_required', 'table_required'])
    })

    it('checks the selected pictures', async () => {
        const images = [
            { name: 'tea.JPG', size: 100 },
            { name: 'big.png', size: 3 * 1024 * 1024 },
            { name: 'extra.webp', size: 1 },
        ]
        const result = await plan(
            (w) => {
                w.sheets.MenuItems[0].cells.image_file = 'tea.jpg'
                w.sheets.MenuItems[1].cells.image_file = 'big.png'
                w.sheets.MenuItems[2].cells.image_file = 'gone.png'
                w.sheets.MenuItems[3].cells.image_file = 'script.svg'
            },
            { images }
        )

        expect(codes(result.errors).sort()).toEqual(['image_missing', 'image_too_large', 'image_type'])
        expect(codes(result.warnings)).toEqual(['image_unused'])
    })

    it('refuses unknown columns, missing sheets and other file types', async () => {
        const columns = (sheet: OnboardingSheet) => ONBOARDING_SHEETS[sheet].map((value) => ({ value, type: String }))
        const file = await writeXlsxFile([
            { sheet: 'Restaurant', data: [[...columns('Restaurant'), { value: 'password', type: String }]] },
            { sheet: 'Categories', data: [columns('Categories')] },
        ] as never)
            .toBlob()
            .then(async (blob) => Buffer.from(await blob.arrayBuffer()))

        const { issues } = await parseWorkbook(file)

        expect(codes(issues).sort()).toEqual(['missing_sheet', 'missing_sheet', 'missing_sheet', 'unknown_column'])
        expect(codes((await parseWorkbook(Buffer.from('name,email'))).issues)).toEqual(['not_xlsx'])
        expect(codes((await parseWorkbook(Buffer.alloc(1024 * 1024 + 1))).issues)).toEqual(['file_too_large'])
    })
})

describe('formulas', () => {
    it('are refused, even when they have a saved result', async () => {
        // The second data sheet is Restaurant; add a formula as Excel stores one
        const files = unzipSync(teaShop)
        const sheet = 'xl/worksheets/sheet2.xml'
        const xml = strFromU8(files[sheet])
        const changed = xml.replace(/<c r="A2"[^>]*>.*?<\/c>/, '<c r="A2" t="str"><f>"Tea"&amp;"Shop"</f><v>TeaShop</v></c>')
        expect(changed).not.toBe(xml)

        const { issues } = await parseWorkbook(Buffer.from(zipSync({ ...files, [sheet]: strToU8(changed) })))

        expect(issues).toEqual([{ sheet: 'Restaurant', row: 2, column: 'name', code: 'formula' }])
    })
})

describe('export', () => {
    const current: CurrentRestaurant = {
        id: '22222222-2222-4222-8222-222222222222',
        version: 'v1',
        // Values that break today's rules for new data must survive an unchanged upload
        info: { name: 'Old', email: '', phone: '0912', address: '', description: '', taxRate: 0.0825, defaultLocale: 'en', logoUrl: null },
        categories: [{ id: 'c1', name: 'A'.repeat(60), translations: {}, sortOrder: 0, isActive: true }],
        items: [
            { id: 'i1', categoryId: 'c1', name: '=Special', translations: {}, price: 0, description: 'D', isAvailable: false, sortOrder: 0, imageUrl: null },
        ],
        tables: [{ id: 't1', tableNumber: 1, name: '', capacity: 4, isActive: true }],
        staff: [{ id: 's1', email: 'a@b.test', fullName: '', phone: '', role: 'restaurant_owner' }],
    }
    const update = async (change: (w: RawWorkbook) => void) => {
        const workbook = await read(await exportWorkbook(current))
        change(workbook)
        return planImport(workbook, context({ current, restaurantId: current.id, takenEmails: new Set(['a@b.test']) }))
    }

    it('uploading an exported file unchanged changes nothing', async () => {
        const result = await update(() => {})

        expect(result.errors).toEqual([])
        expect(result.changes).toEqual([])
    })

    it('lists old and new values, and never removes rows missing from the file', async () => {
        const result = await update((w) => {
            w.sheets.MenuItems[0].cells.price = '1500'
            w.sheets.Tables = []
        })

        expect(result.errors).toEqual([])
        expect(result.changes).toEqual([
            { sheet: 'MenuItems', action: 'change', label: '=Special', fields: [{ field: 'price', from: '0', to: '1500' }] },
        ])
        expect(result.payload.tables).toEqual([])
    })

    it('locks table numbers, staff email and role, and unknown ids', async () => {
        const result = await update((w) => {
            w.sheets.Tables[0].cells.table_number = '2'
            w.sheets.Staff[0].cells.email = 'other@b.test'
            w.sheets.Staff[0].cells.role = 'waiter'
            w.sheets.Categories.push({ row: 3, cells: { name: 'New', id: 'c9' } })
        })

        expect(codes(result.errors).sort()).toEqual(['email_locked', 'role_locked', 'table_number_locked', 'unknown_id'])
    })
})
