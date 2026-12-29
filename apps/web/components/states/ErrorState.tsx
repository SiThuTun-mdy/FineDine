'use client'

import { WifiOff } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** A failed load must never look like "there is nothing here". */
export default function ErrorState({ onRetry, className }: { onRetry: () => void; className?: string }) {
    const t = useTranslations('state')

    return (
        <div role="alert" data-testid="load-error" className={cn('flex flex-col items-center gap-3 px-4 py-10 text-center', className)}>
            <WifiOff aria-hidden="true" className="h-10 w-10 text-gray-400" />
            <p className="text-gray-600">{t('failed')}</p>
            <Button onClick={onRetry}>{t('retry')}</Button>
        </div>
    )
}

/** Shown above older content that could not be refreshed. */
export function StaleNotice({ onRetry }: { onRetry: () => void }) {
    const t = useTranslations('state')

    return (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 px-4 py-2 text-sm text-amber-900">
            <span>{t('stale')}</span>
            <Button variant="outline" onClick={onRetry}>
                {t('retry')}
            </Button>
        </div>
    )
}
