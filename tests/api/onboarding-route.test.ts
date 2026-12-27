import { createHash } from 'crypto'
import { readFileSync } from 'fs'
import path from 'path'
import writeXlsxFile from 'write-excel-file/universal'
import { ONBOARDING_SHEETS, type OnboardingSheet } from '@restaurant-qr/shared'
import { sendImportInvitations } from '../../apps/web/lib/onboarding/invitations'
import { parseWorkbook, type RawWorkbook } from '../../apps/web/lib/onboarding/parseWorkbook'
import { resetDatabase } from '../helpers/resetDatabase'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { createAnonClient, createRoleClient, createServiceClient } from '../helpers/supabaseTestClient'

const BASE_URL = process.env.TEST_APP_URL ?? 'http://localhost:3000'
const PASSWORD = 'Invitee-password-123'
const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
)
const teaShop = readFileSync(path.resolve(__dirname, '../../docs/samples/burmese-tea-shop-onboarding.xlsx'))

async function cookieFor(email: string, password: string): Promise<string> {
    const client = await createRoleClient(email, password)
    const {
        data: { session },
    } = await client.auth.getSession()
    const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321').hostname
    const value = Buffer.from(JSON.stringify(session)).toString('base64url')
    return `sb-${host.split('.')[0]}-auth-token=base64-${value}`
}

async function read(file: Buffer): Promise<RawWorkbook> {
    const { workbook, issues } = await parseWorkbook(file)
    expect(issues).toEqual([])
    return workbook!
}

/** Writes edited rows back into a workbook. */
async function write(workbook: RawWorkbook): Promise<Buffer> {
    const cell = (value: string) => (value ? { value, type: String } : null)
    const sheets: { sheet: string; data: unknown[] }[] = (Object.keys(ONBOARDING_SHEETS) as OnboardingSheet[]).map((sheet) => {
        const columns = [...ONBOARDING_SHEETS[sheet], 'id']
        return {
            sheet,
            data: [columns.map(cell), ...workbook.sheets[sheet].map((r) => columns.map((c) => cell(r.cells[c] ?? '')))],
        }
    })
    if (workbook.meta) {
        sheets.push({
            sheet: 'Meta',
            data: [
                [cell('restaurant_id'), cell(workbook.meta.restaurantId)],
                [cell('version'), cell(workbook.meta.version)],
            ],
        })
    }
    const blob = await writeXlsxFile(sheets as never).toBlob()
    return Buffer.from(await blob.arrayBuffer())
}

describe('restaurant onboarding', () => {
    const serviceClient = createServiceClient()
    let fixture: SeedFixture
    let admin: string

    beforeEach(async () => {
        await resetDatabase(serviceClient)
        // Imported staff are not part of the usual reset
        const { data } = await serviceClient.from('profiles').select('id').like('email', '%@teashop.example.com')
        for (const profile of data ?? []) await serviceClient.auth.admin.deleteUser(profile.id)

        fixture = await seedTestData(serviceClient)
        const superAdmin = fixture.profiles.super_admin
        admin = await cookieFor(superAdmin.email, superAdmin.password)
    }, 60_000)

    type Extra = { restaurantId?: string; images?: unknown; uploaded?: unknown; sha256?: string; newRestaurantId?: string }

    function send(route: 'preview' | 'commit', cookie: string, file: Buffer, extra: Extra = {}) {
        const form = new FormData()
        form.set('file', new Blob([new Uint8Array(file)]), 'restaurant.xlsx')
        for (const [key, value] of Object.entries(extra)) {
            if (value !== undefined) form.set(key, typeof value === 'string' ? value : JSON.stringify(value))
        }
        return fetch(`${BASE_URL}/api/admin/onboarding/${route}`, {
            method: 'POST',
            headers: { Cookie: cookie },
            body: form,
            redirect: 'manual',
        })
    }

    const preview = async (file: Buffer, extra: Extra = {}) => (await (await send('preview', admin, file, extra)).json()).data

    /** Preview then confirm, as the page does. */
    async function importFile(file: Buffer, extra: Extra = {}) {
        const checked = await preview(file, extra)
        expect(checked.errors).toEqual([])
        const response = await send('commit', admin, file, {
            ...extra,
            sha256: checked.sha256,
            newRestaurantId: checked.restaurantId,
        })
        return { status: response.status, body: await response.json(), checked }
    }

    const restaurant = async (id: string) =>
        (await serviceClient.from('restaurants').select('*').eq('id', id).single()).data!

    async function accept(email: string) {
        const { data: invite } = await serviceClient.from('invites').select('id').eq('email', email).single()
        const { data: profile } = await serviceClient.from('profiles').select('id').eq('email', email).single()
        await serviceClient.auth.admin.updateUserById(profile!.id, { password: PASSWORD, email_confirm: true })
        const response = await fetch(`${BASE_URL}/api/staff/invites/${invite!.id}/accept`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: await cookieFor(email, PASSWORD) },
            body: JSON.stringify({ full_name: 'Accepted Person', password: PASSWORD }),
        })
        expect(response.status).toBe(200)
    }

    const exportFile = async (id: string) => {
        const response = await fetch(`${BASE_URL}/api/admin/onboarding/export/${id}`, { headers: { Cookie: admin } })
        expect(response.status).toBe(200)
        return read(Buffer.from(await response.arrayBuffer()))
    }

    it('is closed to everyone but a super admin', async () => {
        expect((await send('preview', '', teaShop)).status).toBe(307)

        for (const role of ['restaurant_owner', 'manager', 'cashier'] as const) {
            const { email, password } = fixture.profiles[role]
            const cookie = await cookieFor(email, password)
            expect((await send('preview', cookie, teaShop)).status).toBe(403)
            expect((await send('commit', cookie, teaShop)).status).toBe(403)

            const client = await createRoleClient(email, password)
            const { error } = await client.rpc('import_restaurant', { p_payload: {}, p_actor: fixture.profiles.super_admin.userId })
            expect(error).not.toBeNull()
        }
    })

    it('imports the tea shop, offline until an owner accepts', async () => {
        const { status, body, checked } = await importFile(teaShop)
        const id = checked.restaurantId

        expect(status).toBe(201)
        expect(body.data.invitations.map((i: { status: string }) => i.status)).toEqual(Array(6).fill('sent'))
        expect(await restaurant(id)).toMatchObject({ is_active: false, activated_at: null, default_locale: 'my' })
        for (const [table, count] of [['categories', 7], ['menu_items', 29], ['tables', 12], ['invites', 6]] as const) {
            const result = await serviceClient.from(table).select('id', { count: 'exact', head: true }).eq('restaurant_id', id)
            expect([table, result.count]).toEqual([table, count])
        }

        // Guests see nothing, and the switch cannot turn it on
        expect((await createAnonClient().from('menu_items').select('id').eq('restaurant_id', id)).data).toEqual([])
        const toggle = await fetch(`${BASE_URL}/api/restaurants/${id}`, { method: 'PATCH', headers: { Cookie: admin } })
        expect(toggle.status).toBe(422)

        await accept('cashier@teashop.example.com')
        expect((await restaurant(id)).is_active).toBe(false)

        await accept('owner@teashop.example.com')
        expect((await restaurant(id)).is_active).toBe(true)
        expect((await createAnonClient().from('menu_items').select('id').eq('restaurant_id', id)).data).toHaveLength(29)
    }, 90_000)

    it('does not create the same restaurant twice', async () => {
        const first = await importFile(teaShop)
        expect(first.status).toBe(201)

        const again = await preview(teaShop)

        expect(again.errors.map((e: { code: string }) => e.code)).toContain('email_in_use')
    }, 90_000)

    it('saves nothing when the file has an error', async () => {
        const workbook = await read(teaShop)
        workbook.sheets.MenuItems[5].cells.price = '100001'
        const file = await write(workbook)

        const checked = await preview(file)
        const response = await send('commit', admin, file, {
            sha256: createHash('sha256').update(file).digest('hex'),
            newRestaurantId: '33333333-3333-4333-8333-333333333333',
        })

        expect(checked.errors).toEqual([expect.objectContaining({ sheet: 'MenuItems', row: 7, code: 'price_range' })])
        expect(response.status).toBe(400)
        expect((await serviceClient.from('restaurants').select('id').eq('name', 'Golden Teacup Sample Tea House')).data).toEqual([])
    })

    it('attaches uploaded pictures and refuses ones that are not there', async () => {
        const workbook = await read(teaShop)
        workbook.sheets.MenuItems[0].cells.image_file = 'tea.png'
        const file = await write(workbook)
        const images = [{ name: 'tea.png', size: PNG.length }]
        const checked = await preview(file, { images })
        const storagePath = `${checked.restaurantId}/${createHash('sha256').update(PNG).digest('hex')}.png`
        const confirm = { images, sha256: checked.sha256, newRestaurantId: checked.restaurantId }

        const missing = await send('commit', admin, file, { ...confirm, uploaded: [{ name: 'tea.png', path: storagePath }] })
        expect(missing.status).toBe(400)

        const superAdmin = await createRoleClient(fixture.profiles.super_admin.email, fixture.profiles.super_admin.password)
        const upload = await superAdmin.storage.from('menu-images').upload(storagePath, PNG, { contentType: 'image/png' })
        expect(upload.error).toBeNull()

        const done = await send('commit', admin, file, { ...confirm, uploaded: [{ name: 'tea.png', path: storagePath }] })
        expect(done.status).toBe(201)
        const { data } = await serviceClient
            .from('menu_items')
            .select('image_url')
            .eq('restaurant_id', checked.restaurantId)
            .not('image_url', 'is', null)
        expect(data).toHaveLength(1)
        expect(data![0].image_url).toContain(storagePath)
    }, 90_000)

    it('updates from an export, keeps missing rows and refuses an old file', async () => {
        const id = (await importFile(teaShop)).checked.restaurantId
        const exported = await exportFile(id)
        expect((await preview(await write(exported), { restaurantId: id })).changes).toEqual([])

        const teaRow = exported.sheets.MenuItems.find((r) => r.cells.name === 'Mohinga')!
        teaRow.cells.price = '2800'
        exported.sheets.MenuItems = [teaRow]
        const file = await write(exported)
        const { status, checked } = await importFile(file, { restaurantId: id })

        expect(status).toBe(201)
        expect(checked.changes).toEqual([
            { sheet: 'MenuItems', action: 'change', label: 'Mohinga', fields: [{ field: 'price', from: '2500', to: '2800' }] },
        ])
        const { data } = await serviceClient.from('menu_items').select('name, price').eq('restaurant_id', id)
        expect(data).toHaveLength(29)
        expect(data!.find((i) => i.name === 'Mohinga')!.price).toBe(2800)
        expect((await restaurant(id)).is_active).toBe(false)

        // The same file again was exported before the change above
        const old = await preview(file, { restaurantId: id })
        expect(old.errors).toEqual([expect.objectContaining({ code: 'stale' })])
    }, 90_000)

    it("refuses another restaurant's file or row", async () => {
        const id = (await importFile(teaShop)).checked.restaurantId
        const exported = await exportFile(id)

        const wrong = await preview(await write(exported), { restaurantId: fixture.restaurantId })
        expect(wrong.errors).toEqual([expect.objectContaining({ code: 'wrong_restaurant' })])

        exported.sheets.MenuItems[0].cells.id = fixture.menuItemId
        const foreign = await preview(await write(exported), { restaurantId: id })
        expect(foreign.errors.map((e: { code: string }) => e.code)).toContain('unknown_id')
    }, 90_000)

    it('keeps the data when an email fails, and sends it on the next try', async () => {
        const first = await importFile(teaShop)
        const importId = first.body.data.importId
        await serviceClient.from('invites').update({ send_status: 'failed' }).eq('email', 'waiter1@teashop.example.com')

        const failed = await sendImportInvitations(serviceClient, importId, {
            send: async () => ({ error: 'mail server down' }),
        })
        expect(failed).toEqual([{ email: 'waiter1@teashop.example.com', status: 'failed', error: 'mail server down' }])
        const { data } = await serviceClient.from('invites').select('send_status, status').eq('email', 'waiter1@teashop.example.com').single()
        expect(data).toEqual({ send_status: 'failed', status: 'pending' })

        const response = await fetch(`${BASE_URL}/api/admin/onboarding/${importId}/resend`, { method: 'POST', headers: { Cookie: admin } })
        expect((await response.json()).data.invitations).toEqual([{ email: 'waiter1@teashop.example.com', status: 'sent' }])
    }, 90_000)
})
