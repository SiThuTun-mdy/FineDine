import { cookies, headers } from 'next/headers'
import { getRequestConfig } from 'next-intl/server'
import { DEFAULT_LOCALE, isLocale, isValidUUID, TIME_ZONE, type Locale } from '@restaurant-qr/shared'
import { createClient } from '@/lib/supabase/server'
import { LOCALE_COOKIE, RESTAURANT_HEADER } from './cookie'

async function restaurantDefault(): Promise<Locale | null> {
    const restaurantId = headers().get(RESTAURANT_HEADER)

    if (!restaurantId || !isValidUUID(restaurantId)) return null

    const { data } = await createClient()
        .from('restaurants')
        .select('default_locale')
        .eq('id', restaurantId)
        .maybeSingle()

    return isLocale(data?.default_locale) ? data.default_locale : null
}

// The language is not part of the URL, so printed table QR codes keep working.
// Order of preference: the person's own choice, the restaurant's default, English.
export default getRequestConfig(async () => {
    const chosen = cookies().get(LOCALE_COOKIE)?.value
    const locale = isLocale(chosen) ? chosen : ((await restaurantDefault()) ?? DEFAULT_LOCALE)

    return {
        locale,
        timeZone: TIME_ZONE,
        messages: (await import(`../messages/${locale}.json`)).default,
    }
})
