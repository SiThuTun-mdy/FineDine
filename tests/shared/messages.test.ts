import en from '../../apps/web/messages/en.json'
import my from '../../apps/web/messages/my.json'

function flatten(node: object, prefix = ''): [string, string][] {
    return Object.entries(node).flatMap(([key, value]) =>
        typeof value === 'string' ? [[prefix + key, value]] : flatten(value, `${prefix}${key}.`)
    )
}

// A plural repeats its placeholders in each form, and Burmese has only one form
const placeholders = (text: string) => Array.from(new Set(text.match(/\{\w+/g) ?? [])).sort()

describe('screen text', () => {
    const english = Object.fromEntries(flatten(en))
    const burmese = Object.fromEntries(flatten(my))

    it('has every key in both languages', () => {
        expect(Object.keys(burmese).sort()).toEqual(Object.keys(english).sort())
    })

    it('keeps the same placeholders and leaves nothing empty', () => {
        for (const [key, text] of Object.entries(english)) {
            expect([key, placeholders(burmese[key])]).toEqual([key, placeholders(text)])
            expect(burmese[key].trim()).not.toBe('')
        }
    })

    it('writes Burmese in Unicode, not Zawgyi', () => {
        // Zawgyi reuses these code points, which standard Burmese text does not contain
        const zawgyiOnly = /[\u1060-\u1097]/

        expect(Object.values(burmese).filter((text) => zawgyiOnly.test(text))).toEqual([])
    })

    it('keys each server message by its English text, which is how screens look it up', () => {
        for (const [key, text] of Object.entries(en.errors)) {
            expect(key).toBe(text.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, ''))
        }
    })
})
