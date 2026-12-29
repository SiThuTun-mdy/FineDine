/**
 * Storage keys only take plain ASCII, so a Burmese or emoji file name is
 * refused as "Invalid key". Keep the safe part of the name, and never a slash.
 */
export function storageFileName(original: string): string {
    const dot = original.lastIndexOf('.')
    const ext = dot > 0 ? original.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : ''
    const base = (dot > 0 ? original.slice(0, dot) : original)
        .replace(/[^A-Za-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80)
    return `${base || 'image'}${ext ? `.${ext.slice(0, 10)}` : ''}`
}
