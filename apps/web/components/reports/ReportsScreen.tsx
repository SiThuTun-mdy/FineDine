'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { ArrowLeft, Download, Loader2 } from 'lucide-react'
import { reportQuerySchema, type ReportQuery } from '@restaurant-qr/shared'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import ErrorState from '@/components/states/ErrorState'
import { DashboardSkeleton } from '@/components/states/Skeletons'
import { useLoad } from '@/hooks/useLoad'
import { createClient } from '@/lib/supabase/client'
import { useFormat } from '@/lib/useFormat'
import { PRESETS, presetRange, type Preset } from '@/lib/reportPeriods'
import ReportView from './ReportView'

const FIELD = 'h-11 w-full min-w-0 rounded-md border border-input bg-white px-3 text-base'
const GROUPS = ['day', 'week', 'month'] as const

export default function ReportsScreen({ role }: { role: 'owner' | 'manager' }) {
    const t = useTranslations('reports')
    const { locale } = useFormat()
    const [restaurantId, setRestaurantId] = useState<string | null>(null)
    const [period, setPeriod] = useState<Preset | 'custom'>('today')
    const [custom, setCustom] = useState(() => presetRange('thisMonth', new Date()))
    const [group, setGroup] = useState<ReportQuery['group']>('day')
    const [exporting, setExporting] = useState(false)
    const [exportFailed, setExportFailed] = useState(false)

    const { status, retry } = useLoad(async () => {
        const supabase = createClient()
        const {
            data: { user },
        } = await supabase.auth.getUser()
        if (!user) throw new Error('Not signed in')

        const { data: profile } = await supabase
            .from('profiles')
            .select('restaurant_id')
            .eq('id', user.id)
            .single()
            .throwOnError()
        if (!profile?.restaurant_id) throw new Error('No restaurant')

        setRestaurantId(profile.restaurant_id)
    })

    const range = period === 'custom' ? custom : presetRange(period, new Date())
    const query = reportQuerySchema.safeParse({ ...range, group })

    const download = async () => {
        if (!query.success) return
        setExporting(true)
        setExportFailed(false)

        try {
            const params = new URLSearchParams({ ...query.data, locale })
            const response = await fetch(`/api/restaurants/${restaurantId}/reports/export?${params}`)
            if (!response.ok) throw new Error(`Request failed: ${response.status}`)

            const url = URL.createObjectURL(await response.blob())
            const link = document.createElement('a')
            link.href = url
            link.download = `sales-report-${query.data.from}-to-${query.data.to}.xlsx`
            link.click()
            URL.revokeObjectURL(url)
        } catch {
            setExportFailed(true)
        }
        setExporting(false)
    }

    if (status === 'loading') return <DashboardSkeleton />
    if (status === 'error') return <ErrorState onRetry={retry} className="min-h-dvh justify-center" />

    return (
        <div className="min-h-dvh bg-gray-50 pb-12">
            <div className="bg-brand-blue">
                <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
                    <Link
                        href={`/${role}`}
                        className="inline-flex min-h-11 items-center gap-2 text-sm text-white/80 hover:text-white"
                    >
                        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                        {t('back')}
                    </Link>
                    <h1 className="text-xl font-bold text-white sm:text-2xl">{t('title')}</h1>
                    <p className="mt-0.5 text-sm text-white/60">{t('subtitle')}</p>
                </div>
            </div>

            <div className="mx-auto max-w-7xl space-y-4 px-4 pt-4 sm:px-6 lg:px-8">
                <Card>
                    <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
                        <label className="text-sm font-medium">
                            <span className="mb-1 block">{t('period')}</span>
                            <select
                                className={FIELD}
                                value={period}
                                onChange={(e) => setPeriod(e.target.value as Preset | 'custom')}
                            >
                                {[...PRESETS, 'custom' as const].map((value) => (
                                    <option key={value} value={value}>
                                        {t(value)}
                                    </option>
                                ))}
                            </select>
                        </label>

                        {period === 'custom' &&
                            (['from', 'to'] as const).map((edge) => (
                                <label key={edge} className="min-w-0 text-sm font-medium">
                                    <span className="mb-1 block">{t(edge)}</span>
                                    <input
                                        type="date"
                                        className={FIELD}
                                        value={custom[edge]}
                                        onChange={(e) => setCustom({ ...custom, [edge]: e.target.value })}
                                    />
                                </label>
                            ))}

                        <label className="text-sm font-medium">
                            <span className="mb-1 block">{t('groupBy')}</span>
                            <select
                                className={FIELD}
                                value={group}
                                onChange={(e) => setGroup(e.target.value as ReportQuery['group'])}
                            >
                                {GROUPS.map((value) => (
                                    <option key={value} value={value}>
                                        {t(value)}
                                    </option>
                                ))}
                            </select>
                        </label>

                        {role === 'owner' && (
                            <Button className="self-end" onClick={download} disabled={exporting || !query.success}>
                                {exporting ? (
                                    <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />
                                ) : (
                                    <Download aria-hidden="true" className="mr-2 h-4 w-4" />
                                )}
                                {exporting ? t('exporting') : t('export')}
                            </Button>
                        )}
                    </CardContent>
                </Card>

                {exportFailed && (
                    <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
                        {t('exportFailed')}
                    </p>
                )}

                {query.success ? (
                    <ReportView
                        key={`${query.data.from}.${query.data.to}.${query.data.group}`}
                        restaurantId={restaurantId!}
                        {...query.data}
                    />
                ) : (
                    <p role="alert" className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
                        {t('invalidPeriod')}
                    </p>
                )}
            </div>
        </div>
    )
}
