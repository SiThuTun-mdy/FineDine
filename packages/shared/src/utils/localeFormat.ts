// Money, number and date display, and typed-number parsing, for English and Burmese.
// Digits and month names are mapped here so every phone shows the same thing,
// whatever locale data its browser has.

export const LOCALES = ['en', 'my'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'en'

export const TIME_ZONE = 'Asia/Yangon'

const MYANMAR_DIGITS = '၀၁၂၃၄၅၆၇၈၉'
const MYANMAR_MONTHS = [
    'ဇန်နဝါရီ', 'ဖေဖော်ဝါရီ', 'မတ်', 'ဧပြီ', 'မေ', 'ဇွန်',
    'ဇူလိုင်', 'ဩဂုတ်', 'စက်တင်ဘာ', 'အောက်တိုဘာ', 'နိုဝင်ဘာ', 'ဒီဇင်ဘာ',
]

export function isLocale(value: unknown): value is Locale {
    return LOCALES.includes(value as Locale)
}

export function localizeDigits(text: string, locale: Locale): string {
    return locale === 'my' ? text.replace(/[0-9]/g, (digit) => MYANMAR_DIGITS[Number(digit)]) : text
}

export function formatNumber(value: number, locale: Locale = DEFAULT_LOCALE, fractionDigits?: number): string {
    const text = new Intl.NumberFormat('en-US', {
        minimumFractionDigits: fractionDigits ?? 0,
        maximumFractionDigits: fractionDigits ?? 2,
    }).format(value)

    return localizeDigits(text, locale)
}

/** Kyat amount. Decimals appear only when the amount has them. */
export function formatMoney(amount: number, locale: Locale = DEFAULT_LOCALE): string {
    const rounded = Math.round(amount * 100) / 100
    const value = formatNumber(rounded, locale, Number.isInteger(rounded) ? 0 : 2)

    return `${value} ${locale === 'my' ? 'ကျပ်' : 'Ks'}`
}

export function formatDate(value: string | Date, locale: Locale = DEFAULT_LOCALE): string {
    const date = new Date(value)

    if (locale !== 'my') {
        return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: TIME_ZONE }).format(date)
    }

    const [year, month, day] = toRestaurantDate(date).split('-')
    return localizeDigits(`${Number(day)} ${MYANMAR_MONTHS[Number(month) - 1]} ${year}`, locale)
}

export function formatTime(value: string | Date, locale: Locale = DEFAULT_LOCALE): string {
    const text = new Intl.DateTimeFormat(locale === 'my' ? 'en-GB' : 'en-US', {
        hour: locale === 'my' ? '2-digit' : 'numeric',
        minute: '2-digit',
        timeZone: TIME_ZONE,
    }).format(new Date(value))

    return localizeDigits(text, locale)
}

export function formatDateTime(value: string | Date, locale: Locale = DEFAULT_LOCALE): string {
    return `${formatDate(value, locale)}, ${formatTime(value, locale)}`
}

/** The calendar date at the restaurant, as YYYY-MM-DD. */
export function toRestaurantDate(date: Date): string {
    return new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: TIME_ZONE,
    }).format(date)
}

/**
 * Parses a typed amount in Myanmar or Western digits, with up to two decimals.
 * Returns null for anything else, including the letter ဝ typed in place of zero.
 */
export function parseDecimalInput(input: string): number | null {
    const western = input.trim().replace(/[၀-၉]/g, (digit) => String(MYANMAR_DIGITS.indexOf(digit)))

    if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{0,2})?$|^\.\d{1,2}$/.test(western)) return null

    return Number(western.replace(/,/g, ''))
}

/** As parseDecimalInput, for whole numbers such as table numbers. */
export function parseIntegerInput(input: string): number | null {
    const value = parseDecimalInput(input)
    return value !== null && Number.isInteger(value) ? value : null
}
