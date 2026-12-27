import { cookies } from 'next/headers'
import { getRequestConfig } from 'next-intl/server'
import { DEFAULT_LOCALE, isLocale, TIME_ZONE } from '@restaurant-qr/shared'
import { LOCALE_COOKIE } from './cookie'

// The language is not part of the URL, so printed table QR codes keep working.
export default getRequestConfig(async () => {
    const chosen = cookies().get(LOCALE_COOKIE)?.value
    const locale = isLocale(chosen) ? chosen : DEFAULT_LOCALE

    return {
        locale,
        timeZone: TIME_ZONE,
        messages: (await import(`../messages/${locale}.json`)).default,
    }
})
