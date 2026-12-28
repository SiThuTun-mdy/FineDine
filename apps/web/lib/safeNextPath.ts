/**
 * Returns `next` only when it is a path on this site, otherwise `fallback`.
 * Stops an email link from sending someone to another site after sign-in.
 */
export function safeNextPath(next: string | null | undefined, fallback: string): string {
    if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) {
        return fallback
    }

    try {
        // A path that only looks local, such as /%2F%2Fexample.com, must not leave the site
        const url = new URL(next, 'http://localhost')

        return url.origin === 'http://localhost' ? `${url.pathname}${url.search}` : fallback
    } catch {
        return fallback
    }
}
