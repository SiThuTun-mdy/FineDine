import { presetRange } from '../../apps/web/lib/reportPeriods'

describe('presetRange', () => {
    // Thursday 5 March 2026, 00:30 in Yangon, still 4 March in UTC
    const now = new Date('2026-03-04T18:00:00Z')

    it.each([
        ['today', '2026-03-05', '2026-03-05'],
        ['yesterday', '2026-03-04', '2026-03-04'],
        ['thisWeek', '2026-03-02', '2026-03-05'],
        ['lastWeek', '2026-02-23', '2026-03-01'],
        ['thisMonth', '2026-03-01', '2026-03-05'],
        ['lastMonth', '2026-02-01', '2026-02-28'],
    ] as const)('%s', (preset, from, to) => {
        expect(presetRange(preset, now)).toEqual({ from, to })
    })

    it('starts the week on Monday even on a Sunday', () => {
        expect(presetRange('thisWeek', new Date('2026-03-08T05:00:00Z'))).toEqual({ from: '2026-03-02', to: '2026-03-08' })
    })

    it('goes back over a year end', () => {
        expect(presetRange('lastMonth', new Date('2026-01-10T05:00:00Z'))).toEqual({ from: '2025-12-01', to: '2025-12-31' })
    })
})
