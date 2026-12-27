'use client'

import { useLocale, useMessages, useTranslations } from 'next-intl'

const BURMESE = /[\u1000-\u109F]/

/**
 * Puts an English message from the API or database on screen in the chosen language.
 * Messages are matched by their English text; one without a translation shows as
 * a general error in Burmese rather than as English.
 */
export function useServerMessage() {
    const locale = useLocale()
    const messages = useMessages()
    const t = useTranslations('errors')
    const general = useTranslations('app')

    return (message: string | null | undefined): string => {
        if (!message) return ''
        // Already on screen in the right language
        if (locale === 'en' || BURMESE.test(message)) return message

        const key = message.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')
        const known = key !== '' && key in (messages.errors as object)

        return known ? t(key) : general('errorGeneric')
    }
}
