'use client'

import { useSyncExternalStore } from 'react'
import { Download } from 'lucide-react'
import { canInstall, promptInstall, subscribe } from '@/lib/pwa/installPrompt'
import { useTranslations } from 'next-intl'

export default function InstallButton() {
    const tr = useTranslations('app')
    const installable = useSyncExternalStore(subscribe, canInstall, () => false)

    if (!installable) return null

    return (
        <button
            type="button"
            onClick={promptInstall}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 transition-all duration-200 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-gray-300"
        >
            <Download aria-hidden="true" className="h-4 w-4 text-brand-orange" />
            {tr('installApp')}
        </button>
    )
}
