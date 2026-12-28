export const ACCEPT_INVITE_PATH = '/auth/accept-invite'
const PASSWORD_RESET_PATHS = ['/auth/forgot-password', '/auth/reset-password']

/**
 * Where to send someone whose invite link opened the wrong page, or null to leave them.
 *
 * Supabase falls back to the site's home page when it does not allow the address the invite
 * asked for. The token stays in the URL fragment, which only the browser sees.
 */
export function inviteForwardPath(pathname: string, hash: string): string | null {
    if (pathname === ACCEPT_INVITE_PATH) return null

    const params = new URLSearchParams(hash.replace(/^#/, ''))
    const invited = params.get('type') === 'invite' && params.has('access_token')
    // An invite link that was already used or has expired. The password reset pages say this
    // themselves about their own links, which carry the same error.
    const expired = params.get('error_code') === 'otp_expired' && !PASSWORD_RESET_PATHS.includes(pathname)

    return invited || expired ? `${ACCEPT_INVITE_PATH}${hash}` : null
}
