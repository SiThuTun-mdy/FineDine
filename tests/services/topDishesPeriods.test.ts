import { getPeriodStarts } from '../../apps/web/lib/topDishesPeriods'

describe('getPeriodStarts', () => {
    it.each([
        ['a Wednesday', new Date(2026, 11, 23, 15, 30), new Date(2026, 11, 21)],
        ['a Monday', new Date(2026, 11, 21, 0, 0), new Date(2026, 11, 21)],
        ['a Sunday', new Date(2026, 11, 27, 23, 59), new Date(2026, 11, 21)],
    ])('starts the week on Monday for %s', (_label, now, weekStart) => {
        expect(getPeriodStarts(now).weekStart).toEqual(weekStart)
    })

    it('can start the week in the previous month', () => {
        expect(getPeriodStarts(new Date(2026, 11, 2))).toEqual({
            weekStart: new Date(2026, 10, 30),
            monthStart: new Date(2026, 11, 1),
        })
    })
})
