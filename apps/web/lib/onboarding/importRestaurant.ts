import { createHash, randomUUID } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { OnboardingChange, OnboardingIssue, OnboardingIssueCode } from '@restaurant-qr/shared'
import { loadRestaurant } from './currentData'
import { sendImportInvitations, type InvitationStatus } from './invitations'
import { parseWorkbook } from './parseWorkbook'
import { planImport, type ImportPlan } from './planImport'
import type { CurrentRestaurant, ImageFile, ImportPayload } from './types'

export interface ImportRequest {
    file: Buffer
    /** Null to create a restaurant, otherwise the one to update. */
    restaurantId: string | null
    images: ImageFile[]
}

export interface Preview {
    mode: 'create' | 'update'
    restaurantId: string
    sha256: string
    errors: OnboardingIssue[]
    warnings: OnboardingIssue[]
    changes: OnboardingChange[]
    counts: Record<string, number>
    /** Picture names to upload before confirming. */
    pictures: { logo: string | null; menu: string[] }
}

/** Where each selected image was uploaded to, by the file name the workbook uses. */
export interface UploadedImage {
    name: string
    path: string
}

const IMAGE_PATH = /^[0-9a-f-]{36}\/[0-9a-f]{64}\.(jpg|png|webp)$/

const issue = (code: OnboardingIssueCode, value?: string): OnboardingIssue => ({
    sheet: null,
    row: null,
    column: null,
    code,
    ...(value !== undefined && { value }),
})

async function readAll(adminClient: SupabaseClient, table: string, columns: string) {
    const all: Record<string, string>[] = []
    for (let from = 0; ; from += 1000) {
        const { data, error } = await adminClient.from(table).select(columns).order('id').range(from, from + 999)
        if (error) throw new Error(error.message)
        all.push(...(data as unknown as Record<string, string>[]))
        if (data.length < 1000) return all
    }
}

async function buildPlan(
    adminClient: SupabaseClient,
    request: ImportRequest,
    newRestaurantId: string
): Promise<{ issues: OnboardingIssue[] } | { plan: ImportPlan; current: CurrentRestaurant | null; sha256: string }> {
    const parsed = await parseWorkbook(request.file)
    if (!parsed.workbook || parsed.issues.length) return { issues: parsed.issues }

    let current: CurrentRestaurant | null = null
    const { meta } = parsed.workbook
    if (request.restaurantId) {
        current = await loadRestaurant(adminClient, request.restaurantId)
        if (!current || meta?.restaurantId !== request.restaurantId) return { issues: [issue('wrong_restaurant')] }
        if (meta.version !== current.version) return { issues: [issue('stale')] }
    } else if (meta) {
        return { issues: [issue('wrong_restaurant')] }
    }

    const [profiles, invites, restaurants] = await Promise.all([
        readAll(adminClient, 'profiles', 'id, email'),
        readAll(adminClient, 'invites', 'id, email, status'),
        readAll(adminClient, 'restaurants', 'id, name'),
    ])
    const open = invites.filter((i) => i.status === 'pending' || i.status === 'pending_approval')

    const sha256 = createHash('sha256').update(request.file).digest('hex')
    const plan = planImport(parsed.workbook, {
        restaurantId: request.restaurantId ?? newRestaurantId,
        fileSha256: sha256,
        current,
        images: request.images,
        takenEmails: new Set([...profiles, ...open].map((p) => (p.email ?? '').toLowerCase())),
        restaurantNames: restaurants.map((r) => r.name),
    })

    return { plan, current, sha256 }
}

/** Checks a workbook and reports what it would do. Writes nothing. */
export async function previewImport(adminClient: SupabaseClient, request: ImportRequest): Promise<Preview> {
    const result = await buildPlan(adminClient, request, randomUUID())
    const base = { mode: request.restaurantId ? ('update' as const) : ('create' as const) }

    if ('issues' in result) {
        const pictures = { logo: null, menu: [] }
        return { ...base, restaurantId: '', sha256: '', errors: result.issues, warnings: [], changes: [], counts: {}, pictures }
    }

    const { plan, sha256 } = result
    return {
        ...base,
        restaurantId: plan.payload.restaurant_id,
        sha256,
        errors: plan.errors,
        warnings: plan.warnings,
        changes: plan.changes,
        counts: plan.payload.counts,
        pictures: {
            logo: plan.payload.restaurant.logo_file,
            menu: plan.payload.items.map((i) => i.image_file).filter((name): name is string => !!name),
        },
    }
}

const bucketUrl = (adminClient: SupabaseClient, bucket: string, path: string) =>
    adminClient.storage.from(bucket).getPublicUrl(path).data.publicUrl

/** The object name within a bucket, for a public URL of that bucket. */
const objectPath = (url: string, bucket: string) => url.split(`/object/public/${bucket}/`)[1] ?? null

async function storedImages(adminClient: SupabaseClient, bucket: string, restaurantId: string) {
    const { data, error } = await adminClient.storage.from(bucket).list(restaurantId, { limit: 1000 })
    if (error) throw new Error(error.message)
    return new Set((data ?? []).map((o) => `${restaurantId}/${o.name}`))
}

/** Points the payload at the uploaded pictures. Returns the names that are not there. */
async function attachImages(adminClient: SupabaseClient, payload: ImportPayload, uploaded: UploadedImage[]) {
    const paths = new Map(uploaded.map((u) => [u.name.toLowerCase(), u.path]))
    const id = payload.restaurant_id
    const [menu, logos] = await Promise.all([
        storedImages(adminClient, 'menu-images', id),
        storedImages(adminClient, 'restaurant-logos', id),
    ])
    const missing: string[] = []

    const url = (bucket: string, stored: Set<string>, name: string) => {
        const path = paths.get(name.toLowerCase())
        if (!path || !IMAGE_PATH.test(path) || !path.startsWith(`${id}/`) || !stored.has(path)) {
            missing.push(name)
            return null
        }
        return bucketUrl(adminClient, bucket, path)
    }

    if (payload.restaurant.logo_file) {
        payload.restaurant.logo_url = url('restaurant-logos', logos, payload.restaurant.logo_file)
    }
    for (const item of payload.items) {
        if (item.image_file) item.image_url = url('menu-images', menu, item.image_file)
    }

    return missing
}

/** Removes this restaurant's pictures in `urls` that nothing points at any more. */
async function removeUnused(adminClient: SupabaseClient, restaurantId: string, bucket: string, paths: string[]) {
    if (!paths.length) return

    const { data, error } =
        bucket === 'menu-images'
            ? await adminClient.from('menu_items').select('url:image_url').eq('restaurant_id', restaurantId)
            : await adminClient.from('restaurants').select('url:logo_url').eq('id', restaurantId)
    if (error) return

    const used = new Set((data as { url: string | null }[]).map((r) => r.url && objectPath(r.url, bucket)))
    const unused = paths.filter((p) => p.startsWith(`${restaurantId}/`) && !used.has(p))
    if (unused.length) await adminClient.storage.from(bucket).remove(unused)
}

export type CommitResult =
    | { importId: string; restaurantId: string; invitations: InvitationStatus[] }
    | { errors: OnboardingIssue[] }

const DATABASE_ERRORS: [RegExp, OnboardingIssueCode][] = [
    [/STALE|UNKNOWN_ROW|UNKNOWN_RESTAURANT/, 'stale'],
    [/EMAIL_IN_USE|invites_one_open_import_per_email/, 'email_in_use'],
    [/restaurant_imports_create_once|tables_restaurant_id_table_number/, 'already_exists'],
]

/**
 * Validates the workbook again, applies it in one transaction and then sends the invitations.
 * `preview` is what the admin confirmed.
 */
export async function commitImport(
    adminClient: SupabaseClient,
    actorId: string,
    request: ImportRequest,
    preview: { sha256: string; restaurantId: string },
    uploaded: UploadedImage[]
): Promise<CommitResult> {
    const result = await buildPlan(adminClient, request, preview.restaurantId)
    if ('issues' in result) return { errors: result.issues }

    const { plan, current, sha256 } = result
    const { payload } = plan
    const restaurantId = payload.restaurant_id

    const discardUploads = async () => {
        const paths = uploaded.map((u) => u.path)
        await removeUnused(adminClient, restaurantId, 'menu-images', paths)
        await removeUnused(adminClient, restaurantId, 'restaurant-logos', paths)
    }

    if (sha256 !== preview.sha256) return { errors: [issue('stale')] }
    if (plan.errors.length) return { errors: plan.errors }

    const missing = await attachImages(adminClient, payload, uploaded)
    if (missing.length) {
        await discardUploads()
        return { errors: missing.map((name) => issue('image_missing', name)) }
    }

    const { data: importId, error } = await adminClient.rpc('import_restaurant', {
        p_payload: payload,
        p_actor: actorId,
    })

    if (error) {
        await discardUploads()
        const known = DATABASE_ERRORS.find(([pattern]) => pattern.test(error.message))
        if (known) return { errors: [issue(known[1])] }
        throw new Error(error.message)
    }

    // Pictures that were replaced
    const replaced = (current?.items ?? []).filter((old) =>
        payload.items.some((i) => i.id === old.id && i.image_url && i.image_url !== old.imageUrl)
    )
    await removeUnused(
        adminClient,
        restaurantId,
        'menu-images',
        replaced.map((i) => i.imageUrl && objectPath(i.imageUrl, 'menu-images')).filter((p): p is string => !!p)
    )
    const oldLogo = current?.info.logoUrl && objectPath(current.info.logoUrl, 'restaurant-logos')
    if (oldLogo && payload.restaurant.logo_url) {
        await removeUnused(adminClient, restaurantId, 'restaurant-logos', [oldLogo])
    }

    const invitations = await sendImportInvitations(adminClient, importId as string)

    return { importId: importId as string, restaurantId, invitations }
}
