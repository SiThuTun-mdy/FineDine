'use client'

import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Languages } from 'lucide-react'
import { LOCALE_COOKIE } from '@/i18n/cookie'
import { cn } from '@/lib/utils'

const ONE_YEAR = 60 * 60 * 24 * 365

/** Switches between English and Burmese. Each language is named in its own script. */
export default function LanguageSwitcher({ className }: { className?: string }) {
    const locale = useLocale()
    const router = useRouter()
    const t = useTranslations('language')
    const next = locale === 'my' ? 'en' : 'my'

    const switchLanguage = () => {
        document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${ONE_YEAR}; samesite=lax`
        // Re-renders with the new messages and keeps client state such as the cart
        router.refresh()
    }

    return (
        <button
            type="button"
            onClick={switchLanguage}
            lang={next}
            aria-label={`${t('label')}: ${next === 'my' ? 'မြန်မာ' : 'English'}`}
            className={cn(
                'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-700 hover:border-brand-orange',
                className
            )}
        >
            <Languages aria-hidden="true" className="h-3.5 w-3.5 text-brand-orange" />
            {next === 'my' ? 'မြန်မာ' : 'English'}
        </button>
    )
}
