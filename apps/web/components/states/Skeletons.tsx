'use client'

import { useTranslations } from 'next-intl'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/** Announces the wait to screen readers; the skeletons inside are only decoration. */
export function LoadingRegion({ className, children }: { className?: string; children: React.ReactNode }) {
    const t = useTranslations('state')

    return (
        <div role="status" data-testid="loading" className={className}>
            <span className="sr-only">{t('loading')}</span>
            {children}
        </div>
    )
}

export function RowsSkeleton({ rows = 3, className }: { rows?: number; className?: string }) {
    return (
        <LoadingRegion className={cn('space-y-3', className)}>
            {Array.from({ length: rows }, (_, i) => (
                <div key={i} className="flex items-center gap-3">
                    <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-2/3" />
                        <Skeleton className="h-3 w-1/3" />
                    </div>
                    <Skeleton className="h-11 w-11 shrink-0" />
                </div>
            ))}
        </LoadingRegion>
    )
}

export function CardsSkeleton({ cards = 3, className }: { cards?: number; className?: string }) {
    return (
        <LoadingRegion className={cn('grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3', className)}>
            {Array.from({ length: cards }, (_, i) => (
                <div key={i} className="space-y-3 rounded-lg border bg-white p-4">
                    <Skeleton className="h-5 w-1/2" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-11 w-full" />
                </div>
            ))}
        </LoadingRegion>
    )
}

/** The shape of a staff dashboard: title bar, then cards. */
export function DashboardSkeleton() {
    return (
        <div className="min-h-dvh bg-gray-50">
            <div className="bg-brand-blue px-4 py-6">
                <Skeleton className="h-6 w-48 bg-white/20" />
                <Skeleton className="mt-2 h-4 w-32 bg-white/20" />
            </div>
            <CardsSkeleton className="mx-auto max-w-7xl p-4" />
        </div>
    )
}
