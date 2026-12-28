'use client'

import { useMessages, useTranslations } from 'next-intl'

/** The name of a staff role in the chosen language; an unknown role shows as it is stored. */
export function useRoleName() {
    const messages = useMessages()
    const t = useTranslations('role')

    return (role: string) => (role in (messages.role as object) ? t(role) : role)
}
