'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Locale } from '@restaurant-qr/shared'
import { useTranslations } from 'next-intl'

interface Props {
    restaurantId: string
    initialLocale: Locale
}

/** The language guests and staff see until they choose one themselves. */
export default function DefaultLanguageSetting({ restaurantId, initialLocale }: Props) {
    const tr = useTranslations('app')
    const [locale, setLocale] = useState(initialLocale)
    const [message, setMessage] = useState<string | null>(null)
    const router = useRouter()

    const save = async (next: Locale) => {
        const previous = locale
        setLocale(next)
        setMessage(null)

        const res = await fetch(`/api/restaurants/${restaurantId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ default_locale: next }),
        })

        if (!res.ok) {
            setLocale(previous)
            setMessage(tr('languageSaveFailed'))
            return
        }

        setMessage(tr('saved'))
        router.refresh()
    }

    return (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-white p-3 text-sm">
            <label htmlFor="default-language" className="font-medium text-gray-700">
                {tr('defaultLanguage')}
            </label>
            <select
                id="default-language"
                value={locale}
                onChange={(e) => save(e.target.value as Locale)}
                className="h-11 rounded-lg border border-gray-200 bg-white px-2"
            >
                <option value="en">English</option>
                <option value="my">မြန်မာ</option>
            </select>
            {message && <span role="status" className="text-gray-500">{message}</span>}
        </div>
    )
}
