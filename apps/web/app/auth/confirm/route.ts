import { NextResponse, type NextRequest } from 'next/server'
import { authConfirmQuerySchema } from '@restaurant-qr/shared'
import { createClient } from '@/lib/supabase/server'
import { safeNextPath } from '@/lib/safeNextPath'

const RESET_PAGE = '/auth/reset-password'

// The session cookie belongs to the host the browser used, so send the person back to it.
// request.nextUrl reports `localhost` in development even when the link opened 127.0.0.1.
function browserOrigin(request: NextRequest): string {
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
    const protocol = request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '')

    return host && /^[A-Za-z0-9.-]+(:\d+)?$/.test(host) && /^https?$/.test(protocol)
        ? `${protocol}://${host}`
        : request.nextUrl.origin
}

/**
 * Opens the link from a password reset email: signs the person in with it, then sends them to
 * the page where they choose a new password.
 */
export async function GET(request: NextRequest) {
    const { searchParams } = request.nextUrl
    const origin = browserOrigin(request)
    const parsed = authConfirmQuerySchema.safeParse(Object.fromEntries(searchParams))
    const next = safeNextPath(parsed.success ? parsed.data.next : null, RESET_PAGE)
    const failed = NextResponse.redirect(new URL(`${RESET_PAGE}?error=link`, origin))

    if (!parsed.success) return failed

    const { token_hash, type, code } = parsed.data
    const supabase = createClient()

    if (token_hash && type) {
        const { error } = await supabase.auth.verifyOtp({ token_hash, type })
        if (!error) return NextResponse.redirect(new URL(next, origin))
    } else if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code)
        if (!error) return NextResponse.redirect(new URL(next, origin))
    }

    return failed
}
