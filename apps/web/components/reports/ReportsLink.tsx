'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { BarChart3 } from 'lucide-react'

/** The way into Reports from a dashboard's blue header. */
export default function ReportsLink({ href }: { href: string }) {
    const t = useTranslations('reports')

    return (
        <Link
            href={href}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-medium text-white transition-colors hover:bg-white/20"
        >
            <BarChart3 aria-hidden="true" className="h-4 w-4" />
            {t('title')}
        </Link>
    )
}
