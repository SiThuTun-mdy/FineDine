import { categorySchema, localizedText, menuItemDetailsSchema } from '../../packages/shared/src'

const dish = { name: 'Mohinga', description: 'Fish soup', translations: { my: { name: 'မုန့်ဟင်းခါး' } } }

describe('menu text', () => {
    it('uses the Burmese text and falls back to English for what is missing', () => {
        expect(localizedText(dish, 'my')).toEqual({ name: 'မုန့်ဟင်းခါး', description: 'Fish soup' })
        expect(localizedText(dish, 'en')).toEqual({ name: 'Mohinga', description: 'Fish soup' })
        expect(localizedText({ name: 'Tea' }, 'my')).toEqual({ name: 'Tea', description: '' })
    })

    it('drops empty translations', () => {
        const parsed = menuItemDetailsSchema.parse({ translations: { my: { name: ' ', description: '' } } })

        expect(parsed).toEqual({ translations: {} })
    })

    it('refuses unknown languages and fields', () => {
        expect(menuItemDetailsSchema.safeParse({ translations: { fr: { name: 'x' } } }).success).toBe(false)
        expect(menuItemDetailsSchema.safeParse({ translations: { my: { price: '1' } } }).success).toBe(false)
    })

    it('does not reset translations when a category is partly updated', () => {
        expect(categorySchema.partial().parse({ name: 'Mains' })).not.toHaveProperty('translations')
    })
})
