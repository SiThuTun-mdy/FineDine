import { canManageAccount } from '../../apps/web/lib/services/staffAccountService'

describe('canManageAccount', () => {
    it.each([
        ['an account with no profile', null, true],
        ['a customer', { role: 'customer', restaurant_id: null }, true],
        ['staff of the same restaurant', { role: 'waiter', restaurant_id: 'r1' }, true],
        ['staff of another restaurant', { role: 'waiter', restaurant_id: 'r2' }, false],
        ['an owner of the same restaurant', { role: 'restaurant_owner', restaurant_id: 'r1' }, false],
        ['a super admin', { role: 'super_admin', restaurant_id: null }, false],
    ])('%s', (_label, profile, expected) => {
        expect(canManageAccount(profile, 'r1')).toBe(expected)
    })
})
