import { toLocalDate, withTodaysSpecials } from '../../apps/web/lib/todaysSpecials'

const category = (items: { name: string; special_date: string | null }[]) => ({
    id: 'mains',
    name: 'Mains',
    sort_order: 0,
    items,
})

describe('todaysSpecials', () => {
    it('formats the local calendar date', () => {
        expect(toLocalDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    })

    it("adds today's items in a first section and keeps them in their category", () => {
        const soup = { name: 'Soup', special_date: '2026-12-23' }
        const old = { name: 'Old', special_date: '2026-12-22' }
        const mains = category([soup, old])

        const [specials, ...rest] = withTodaysSpecials([mains], '2026-12-23')

        expect(specials.name).toBe("Today's Special")
        expect(specials.items).toEqual([soup])
        expect(rest).toEqual([mains])
    })

    it('adds no section when nothing is featured today', () => {
        const categories = [category([{ name: 'Old', special_date: null }])]

        expect(withTodaysSpecials(categories, '2026-12-23')).toBe(categories)
    })
})
