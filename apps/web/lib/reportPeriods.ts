import { toRestaurantDate } from '@restaurant-qr/shared'

export const PRESETS = ['today', 'yesterday', 'thisWeek', 'lastWeek', 'thisMonth', 'lastMonth'] as const
export type Preset = (typeof PRESETS)[number]

/** First and last day, as dates at the restaurant. Weeks start on Monday. */
export function presetRange(preset: Preset, now: Date): { from: string; to: string } {
    // The restaurant's calendar day, held at UTC midnight so the arithmetic has no time zone
    const today = new Date(`${toRestaurantDate(now)}T00:00:00Z`)
    const [year, month, day] = [today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()]
    const monday = day - ((today.getUTCDay() + 6) % 7)
    const date = (m: number, d: number) => new Date(Date.UTC(year, m, d)).toISOString().slice(0, 10)

    switch (preset) {
        case 'today':
            return { from: date(month, day), to: date(month, day) }
        case 'yesterday':
            return { from: date(month, day - 1), to: date(month, day - 1) }
        case 'thisWeek':
            return { from: date(month, monday), to: date(month, day) }
        case 'lastWeek':
            return { from: date(month, monday - 7), to: date(month, monday - 1) }
        case 'thisMonth':
            return { from: date(month, 1), to: date(month, day) }
        case 'lastMonth':
            return { from: date(month - 1, 1), to: date(month, 0) }
    }
}
