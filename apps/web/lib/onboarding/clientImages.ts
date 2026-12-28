'use client'

import { createClient } from '@/lib/supabase/client'

/** The image type from the file's first bytes, not from its name. */
export function imageType(bytes: Uint8Array): 'jpg' | 'png' | 'webp' | null {
    const starts = (signature: number[], at = 0) => signature.every((byte, i) => bytes[at + i] === byte)

    if (starts([0xff, 0xd8, 0xff])) return 'jpg'
    if (starts([0x89, 0x50, 0x4e, 0x47])) return 'png'
    if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return 'webp'
    return null
}

/**
 * Uploads one picture under the restaurant's folder, named by its content, so a retry
 * does not add a second copy. Returns its path, or null if it is not a picture or fails.
 */
export async function uploadPicture(
    bucket: 'menu-images' | 'restaurant-logos',
    restaurantId: string,
    file: File
): Promise<string | null> {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const type = imageType(bytes)
    if (!type) return null

    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    const hash = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
    const path = `${restaurantId}/${hash}.${type}`

    const { error } = await createClient()
        .storage.from(bucket)
        .upload(path, file, { contentType: type === 'jpg' ? 'image/jpeg' : `image/${type}` })

    return error && !/exists|duplicate/i.test(error.message) ? null : path
}
