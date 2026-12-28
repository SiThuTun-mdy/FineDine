jest.mock('@/lib/supabase/server', () => ({
    createClient: jest.fn(),
}))

import { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { GET } from '../../apps/web/app/auth/confirm/route'

const mockCreateClient = createClient as jest.MockedFunction<typeof createClient>

const verifyOtp = jest.fn()
const exchangeCodeForSession = jest.fn()

function confirm(query: string, headers: Record<string, string> = {}) {
    return GET(new NextRequest(`http://localhost:3000/auth/confirm${query}`, { headers }))
}

function redirectedTo(response: Response) {
    return response.headers.get('location')
}

describe('GET /auth/confirm', () => {
    beforeEach(() => {
        jest.clearAllMocks()
        verifyOtp.mockResolvedValue({ error: null })
        exchangeCodeForSession.mockResolvedValue({ error: null })
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- only the auth calls the route makes
        mockCreateClient.mockReturnValue({ auth: { verifyOtp, exchangeCodeForSession } } as any)
    })

    it('signs in with a recovery token hash and opens the reset page', async () => {
        const response = await confirm('?token_hash=abc123&type=recovery&next=/auth/reset-password')

        expect(verifyOtp).toHaveBeenCalledWith({ token_hash: 'abc123', type: 'recovery' })
        expect(redirectedTo(response)).toBe('http://localhost:3000/auth/reset-password')
    })

    it('signs in with a code from the default email template', async () => {
        const response = await confirm('?code=xyz789&next=/auth/reset-password')

        expect(exchangeCodeForSession).toHaveBeenCalledWith('xyz789')
        expect(redirectedTo(response)).toBe('http://localhost:3000/auth/reset-password')
    })

    it('opens the reset page when the link has no next', async () => {
        const response = await confirm('?token_hash=abc123&type=recovery')

        expect(redirectedTo(response)).toBe('http://localhost:3000/auth/reset-password')
    })

    it('never sends the person to another site', async () => {
        for (const next of ['//evil.example', 'https://evil.example/x', '/\\evil.example']) {
            const response = await confirm(`?token_hash=abc123&type=recovery&next=${encodeURIComponent(next)}`)

            expect(redirectedTo(response)).toBe('http://localhost:3000/auth/reset-password')
        }
    })

    it('reports an expired or used link', async () => {
        verifyOtp.mockResolvedValue({ error: { message: 'Token has expired or is invalid' } })

        const response = await confirm('?token_hash=old&type=recovery')

        expect(redirectedTo(response)).toBe('http://localhost:3000/auth/reset-password?error=link')
    })

    it('reports a code that cannot be exchanged, such as one opened in another browser', async () => {
        exchangeCodeForSession.mockResolvedValue({ error: { message: 'invalid flow state' } })

        const response = await confirm('?code=xyz789')

        expect(redirectedTo(response)).toBe('http://localhost:3000/auth/reset-password?error=link')
    })

    it('rejects a link with nothing to sign in with', async () => {
        const response = await confirm('')

        expect(verifyOtp).not.toHaveBeenCalled()
        expect(exchangeCodeForSession).not.toHaveBeenCalled()
        expect(redirectedTo(response)).toBe('http://localhost:3000/auth/reset-password?error=link')
    })

    it('returns to the host the browser used, which holds the session cookie', async () => {
        const response = await confirm('?token_hash=abc123&type=recovery', { host: '127.0.0.1:3000' })

        expect(redirectedTo(response)).toBe('http://127.0.0.1:3000/auth/reset-password')
    })

    it('uses the forwarded host and protocol behind a proxy', async () => {
        const response = await confirm('?token_hash=abc123&type=recovery', {
            host: 'internal:3000',
            'x-forwarded-host': 'finedine-one.vercel.app',
            'x-forwarded-proto': 'https',
        })

        expect(redirectedTo(response)).toBe('https://finedine-one.vercel.app/auth/reset-password')
    })

    it('ignores a malformed host', async () => {
        const response = await confirm('?token_hash=abc123&type=recovery', { 'x-forwarded-host': 'evil.example/path' })

        expect(redirectedTo(response)).toBe('http://localhost:3000/auth/reset-password')
    })

    it('accepts only recovery links', async () => {
        const response = await confirm('?token_hash=abc123&type=signup')

        expect(verifyOtp).not.toHaveBeenCalled()
        expect(redirectedTo(response)).toBe('http://localhost:3000/auth/reset-password?error=link')
    })
})
