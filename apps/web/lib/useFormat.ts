'use client'

import { useLocale } from 'next-intl'
import {
    formatDate,
    formatDateTime,
    formatMoney,
    formatNumber,
    formatTime,
    type Locale,
} from '@restaurant-qr/shared'

/** The shared formatters, bound to the language the screen is shown in. */
export function useFormat() {
    const locale = useLocale() as Locale

    return {
        locale,
        money: (amount: number) => formatMoney(amount, locale),
        number: (value: number, fractionDigits?: number) => formatNumber(value, locale, fractionDigits),
        date: (value: string | Date) => formatDate(value, locale),
        time: (value: string | Date) => formatTime(value, locale),
        dateTime: (value: string | Date) => formatDateTime(value, locale),
    }
}
