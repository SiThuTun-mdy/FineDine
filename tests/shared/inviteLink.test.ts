import { inviteForwardPath } from '../../apps/web/lib/inviteLink'

describe('inviteForwardPath', () => {
    const invite = '#access_token=a.b.c&refresh_token=r&type=invite'

    it('takes an invite token from any other page to set a password', () => {
        for (const page of ['/login', '/', '/super-admin']) {
            expect(inviteForwardPath(page, invite)).toBe(`/auth/accept-invite${invite}`)
        }
    })

    it('takes a used or expired link there too, to say so', () => {
        const hash = '#error=access_denied&error_code=otp_expired&error_description=expired'

        expect(inviteForwardPath('/login', hash)).toBe(`/auth/accept-invite${hash}`)
    })

    it('leaves a failed password reset link on the reset pages', () => {
        expect(inviteForwardPath('/auth/reset-password', '#error_code=otp_expired')).toBeNull()
    })

    it('leaves everything else alone', () => {
        expect(inviteForwardPath('/auth/accept-invite', invite)).toBeNull()
        expect(inviteForwardPath('/login', '')).toBeNull()
        expect(inviteForwardPath('/login', '#access_token=a.b.c&type=recovery')).toBeNull()
        expect(inviteForwardPath('/login', '#type=invite')).toBeNull()
    })
})
