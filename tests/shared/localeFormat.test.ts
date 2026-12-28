import {
    formatDate,
    formatMoney,
    formatNumber,
    formatTime,
    menuItemSchema,
    parseDecimalInput,
    parseIntegerInput,
    toRestaurantDate,
} from '../../packages/shared/src'

describe('money and number formatting', () => {
    it.each([
        [12500, '12,500 Ks', '၁၂,၅၀၀ ကျပ်'],
        [1250.5, '1,250.50 Ks', '၁,၂၅၀.၅၀ ကျပ်'],
        [0, '0 Ks', '၀ ကျပ်'],
    ])('formats %p', (amount, en, my) => {
        expect(formatMoney(amount, 'en')).toBe(en)
        expect(formatMoney(amount, 'my')).toBe(my)
    })

    it('keeps the asked number of decimals', () => {
        expect(formatNumber(5, 'en', 1)).toBe('5.0')
        expect(formatNumber(12, 'my')).toBe('၁၂')
    })

    it('shows the time in Yangon, not on the device', () => {
        // 20:00 UTC is 02:30 the next day in Yangon
        const late = '2026-12-27T20:00:00Z'

        expect(toRestaurantDate(new Date(late))).toBe('2026-12-28')
        expect(formatTime(late, 'my')).toBe('၀၂:၃၀')
        expect(formatDate(late, 'my')).toBe('၂၈ ဒီဇင်ဘာ ၂၀၂၆')
    })
})

describe('typed numbers', () => {
    it.each([
        ['12500', 12500],
        ['၁၂၅၀၀', 12500],
        ['၁၂,၅၀၀.၅', 12500.5],
        [' ၁၂.25 ', 12.25],
        ['.5', 0.5],
    ])('reads %p', (input, value) => {
        expect(parseDecimalInput(input)).toBe(value)
    })

    it.each(['', 'abc', '-1', '1.234', '1,25', 'ဝ', '၁ဝဝ'])('rejects %p', (input) => {
        expect(parseDecimalInput(input)).toBeNull()
    })

    it('rejects decimals where a whole number is needed', () => {
        expect(parseIntegerInput('၄')).toBe(4)
        expect(parseIntegerInput('4.5')).toBeNull()
    })

    it('allows a dish up to 100,000 kyat', () => {
        const item = { name: 'Feast', category_id: '00000000-0000-4000-8000-000000000001' }

        expect(menuItemSchema.safeParse({ ...item, price: 100_000 }).success).toBe(true)
        expect(menuItemSchema.safeParse({ ...item, price: 100_000.01 }).success).toBe(false)
    })
})
