/**
 * Browser side of POST /api/uploads, shared by the super admin, owner and
 * manager screens. The limits match the Storage buckets
 * (supabase/migrations/20260708020000_storage_buckets.sql) so a bad file is
 * refused before it is sent.
 */

export type ImageBucket = 'restaurant-logos' | 'menu-images'

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']
export const IMAGE_ACCEPT = IMAGE_TYPES.join(',')

export const IMAGE_MAX_MB: Record<ImageBucket, number> = {
    'restaurant-logos': 5,
    'menu-images': 10,
}

export type ImageProblem = 'type' | 'size'

/** Why a file can't go into the bucket, or null when it can. */
export function checkImage(bucket: ImageBucket, file: File): ImageProblem | null {
    if (!IMAGE_TYPES.includes(file.type)) return 'type'
    if (file.size > IMAGE_MAX_MB[bucket] * 1024 * 1024) return 'size'
    return null
}

export type UploadResult =
    | { ok: true; url: string }
    // message is the server's English text; null means it sent none
    | { ok: false; message: string | null; status: number }

export async function uploadImage(
    bucket: ImageBucket,
    restaurantId: string,
    file: File
): Promise<UploadResult> {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('bucket', bucket)
    formData.append('restaurantId', restaurantId)

    let response: Response
    try {
        response = await fetch('/api/uploads', { method: 'POST', body: formData })
    } catch {
        return { ok: false, message: null, status: 0 }
    }

    const body = await response.json().catch(() => null)
    const url: unknown = body?.data?.publicUrl

    if (!response.ok || typeof url !== 'string' || url === '') {
        return { ok: false, message: body?.error?.message ?? null, status: response.status }
    }
    return { ok: true, url }
}
