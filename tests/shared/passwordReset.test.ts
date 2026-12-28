import {
    acceptInviteSchema,
    forgotPasswordSchema,
    newPasswordSchema,
    resetPasswordSchema,
} from '@restaurant-qr/shared'
import { safeNextPath } from '../../apps/web/lib/safeNextPath'

const firstError = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
    result.success ? null : result.error?.issues[0].message

describe('newPasswordSchema', () => {
    it('accepts a password that meets every rule', () => {
        expect(newPasswordSchema.safeParse('Trattoria2026').success).toBe(true)
    })

    it.each([
        ['Ab1', 'Password must be at least 8 characters'],
        [`Aa1${'x'.repeat(126)}`, 'Password must be 128 characters or less'],
        ['trattoria2026', 'Password must contain at least one uppercase letter'],
        ['TRATTORIA2026', 'Password must contain at least one lowercase letter'],
        ['Trattoria', 'Password must contain at least one number'],
    ])('rejects %s', (password, message) => {
        expect(firstError(newPasswordSchema.safeParse(password))).toBe(message)
    })

    it('is the rule used when accepting an invite', () => {
        const result = acceptInviteSchema.safeParse({ full_name: 'Mya', password: 'trattoria2026' })

        expect(firstError(result)).toBe('Password must contain at least one uppercase letter')
    })
})

describe('resetPasswordSchema', () => {
    it('accepts matching passwords', () => {
        const result = resetPasswordSchema.safeParse({ password: 'Trattoria2026', confirm_password: 'Trattoria2026' })

        expect(result.success).toBe(true)
    })

    it('rejects passwords that do not match', () => {
        const result = resetPasswordSchema.safeParse({ password: 'Trattoria2026', confirm_password: 'Trattoria2025' })

        expect(firstError(result)).toBe('Passwords do not match')
    })

    it('checks the rules before the match', () => {
        const result = resetPasswordSchema.safeParse({ password: 'short', confirm_password: 'short' })

        expect(firstError(result)).toBe('Password must be at least 8 characters')
    })
})

describe('forgotPasswordSchema', () => {
    it('trims the email', () => {
        const result = forgotPasswordSchema.safeParse({ email: '  waiter.demo1@demo.local ' })

        expect(result.success && result.data.email).toBe('waiter.demo1@demo.local')
    })

    it.each([
        ['', 'Email is required'],
        ['not-an-email', 'Please enter a valid email address'],
    ])('rejects "%s"', (email, message) => {
        expect(firstError(forgotPasswordSchema.safeParse({ email }))).toBe(message)
    })
})

describe('safeNextPath', () => {
    it.each([
        ['/auth/reset-password', '/auth/reset-password'],
        ['/staff?tab=tables', '/staff?tab=tables'],
    ])('keeps the path %s', (next, expected) => {
        expect(safeNextPath(next, '/fallback')).toBe(expected)
    })

    it.each([null, undefined, '', 'auth/reset-password', '//evil.example', 'https://evil.example', '/\\evil.example'])(
        'falls back for %p',
        (next) => {
            expect(safeNextPath(next, '/fallback')).toBe('/fallback')
        },
    )
})
