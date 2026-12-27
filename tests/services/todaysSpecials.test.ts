import { toLocalDate, withTodaysSpecials } from '../../apps/web/lib/todaysSpecials'

const category = (items: { name: string; special_date: string | null }[]) => ({
    id: 'mains',
    name: 'Mains',
    sort_order: 0,
    items,
})

describe('todaysSpecials', () => {
    it("uses the restaurant's calendar date, not the viewer's", () => {
        // 18:00 UTC is already the next day in Yangon (UTC+06:30)
        expect(toLocalDate(new Date('2026-01-05T18:00:00Z'))).toBe('2026-01-06')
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
