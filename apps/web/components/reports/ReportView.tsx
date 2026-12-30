'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { localizedText, toRestaurantDate, type ReportQuery, type SalesReport } from '@restaurant-qr/shared'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import ErrorState, { StaleNotice } from '@/components/states/ErrorState'
import { DashboardSkeleton } from '@/components/states/Skeletons'
import { useLoad } from '@/hooks/useLoad'
import { createClient } from '@/lib/supabase/client'
import { useFormat } from '@/lib/useFormat'
import { METHOD_LABELS, ORDER_TYPE_LABELS, WEEKDAY_LABELS } from '@/lib/reportLabels'
import BarList from './BarList'

const POLL_MS = 60_000

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
    return (
        <Card>
            <CardHeader className="p-4 sm:p-6">
                <CardTitle className="text-lg text-brand-blue">{title}</CardTitle>
                {hint && <p className="text-sm text-gray-500">{hint}</p>}
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">{children}</CardContent>
        </Card>
    )
}

/** One period's figures. Give it a key per query, so an old answer can never show under a new period. */
export default function ReportView({ restaurantId, from, to, group }: { restaurantId: string } & ReportQuery) {
    const t = useTranslations('reports')
    const format = useFormat()
    const [report, setReport] = useState<SalesReport | null>(null)
    const latest = useRef(0)

    const { status, stale, reload, retry } = useLoad(async () => {
        const request = ++latest.current
        const query = new URLSearchParams({ from, to, group })
        const response = await fetch(`/api/restaurants/${restaurantId}/reports?${query}`)
        if (!response.ok) throw new Error(`Request failed: ${response.status}`)

        const { data } = (await response.json()) as { data: SalesReport }
        // A slower, older refresh must not overwrite a newer one
        if (request === latest.current) setReport(data)
    })

    // Only a period that includes today can still change
    const live = to >= toRestaurantDate(new Date())

    useEffect(() => {
        if (!live) return

        const supabase = createClient()
        let pending: ReturnType<typeof setTimeout> | undefined
        const refresh = () => {
            clearTimeout(pending)
            pending = setTimeout(reload, 1000)
        }
        const filter = `restaurant_id=eq.${restaurantId}`
        const channel = supabase
            .channel(`reports-${restaurantId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'payments', filter }, refresh)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter }, refresh)
            .subscribe()
        const poll = setInterval(reload, POLL_MS)

        return () => {
            clearTimeout(pending)
            clearInterval(poll)
            supabase.removeChannel(channel)
        }
    }, [live, restaurantId, reload])

    if (status === 'error') return <ErrorState onRetry={retry} />
    if (!report) return <DashboardSkeleton />

    const { summary, attention } = report
    const empty = t('nothing')
    const bills = (count: number) => t('billCount', { count: format.number(count) })
    const orders = (count: number) => t('orderCount', { count: format.number(count) })

    const figures = [
        ['netSales', format.money(summary.netSales)],
        ['received', format.money(summary.received)],
        ['paidBills', format.number(summary.paidBills)],
        ['averageBill', format.money(summary.averageBill)],
        ['grossSales', format.money(summary.grossSales)],
        ['discounts', format.money(summary.discounts)],
        ['tax', format.money(summary.tax)],
        ['refunds', format.money(summary.refunds)],
        ['receivedAfterRefunds', format.money(summary.receivedAfterRefunds)],
    ] as const

    const sold = (rows: SalesReport['items'] | SalesReport['categories']) =>
        rows.map((row) => ({
            key: 'menuItemId' in row ? row.menuItemId : row.categoryId,
            label: localizedText(row, format.locale).name,
            detail: t('quantity', { count: format.number(row.quantity) }),
            value: format.money(row.amount),
            size: row.amount,
        }))

    return (
        <div className="space-y-4">
            {stale && <StaleNotice onRetry={reload} />}

            <Section title={t('summary')}>
                <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
                    {figures.map(([key, value]) => (
                        <div
                            key={key}
                            data-testid={`figure-${key}`}
                            className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-lg border p-3 sm:block"
                        >
                            <dt className="text-sm text-gray-600">{t(key)}</dt>
                            <dd className="ml-auto text-lg font-bold text-brand-blue sm:ml-0 sm:text-xl">{value}</dd>
                        </div>
                    ))}
                </dl>
            </Section>

            <Section title={t('trend')}>
                <BarList
                    empty={empty}
                    bars={report.trend.map((row) => ({
                        key: row.period,
                        label: format.date(row.period),
                        detail: [
                            bills(row.paidBills),
                            row.refunds > 0 ? t('refundAmount', { amount: format.money(row.refunds) }) : null,
                        ]
                            .filter(Boolean)
                            .join(' · '),
                        value: format.money(row.netSales),
                        size: row.netSales,
                    }))}
                />
            </Section>

            <div className="grid gap-4 lg:grid-cols-2">
                <Section title={t('orderTypes')}>
                    <BarList
                        empty={empty}
                        bars={report.orderTypes.map((row) => ({
                            key: row.orderType,
                            label: t(ORDER_TYPE_LABELS[row.orderType]),
                            detail: bills(row.paidBills),
                            value: format.money(row.netSales),
                            size: row.netSales,
                        }))}
                    />
                </Section>

                <Section title={t('paymentMethods')}>
                    <BarList
                        empty={empty}
                        bars={report.paymentMethods.map((row) => ({
                            key: row.method,
                            label: t(METHOD_LABELS[row.method]),
                            detail: [
                                bills(row.paidBills),
                                row.refunds > 0 ? t('refundAmount', { amount: format.money(row.refunds) }) : null,
                            ]
                                .filter(Boolean)
                                .join(' · '),
                            value: format.money(row.received),
                            size: row.received,
                        }))}
                    />
                </Section>

                <Section title={t('items')} hint={t('itemsHint')}>
                    <BarList empty={empty} bars={sold(report.items)} />
                </Section>

                <Section title={t('categories')} hint={t('itemsHint')}>
                    <BarList empty={empty} bars={sold(report.categories)} />
                </Section>

                <Section title={t('tables')}>
                    <BarList
                        empty={empty}
                        bars={report.tables.map((row) => ({
                            key: row.tableId,
                            label: t('table', { number: format.number(row.tableNumber) }),
                            detail: [
                                bills(row.paidBills),
                                row.averageMinutes === null
                                    ? null
                                    : t('minutes', { count: format.number(row.averageMinutes) }),
                            ]
                                .filter(Boolean)
                                .join(' · '),
                            value: format.money(row.netSales),
                            size: row.netSales,
                        }))}
                    />
                </Section>

                <Section title={t('attention')}>
                    <dl className="space-y-2">
                        {(['cancelled', 'servedUnpaid', 'cancelledPaid'] as const).map((key) => (
                            <div
                                key={key}
                                data-testid={`attention-${key}`}
                                className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-lg border p-3"
                            >
                                <dt className="min-w-0 text-sm font-medium">{t(key)}</dt>
                                <dd className="ml-auto text-sm text-gray-700">
                                    {orders(attention[key].count)} · {format.money(attention[key].value)}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </Section>

                <Section title={t('peakHours')} hint={t('peakHint')}>
                    <BarList
                        empty={empty}
                        bars={report.hours.map((row) => ({
                            key: String(row.hour),
                            label: format.time(`2026-01-01T${String(row.hour).padStart(2, '0')}:00:00+06:30`),
                            value: orders(row.orders),
                            size: row.orders,
                        }))}
                    />
                </Section>

                <Section title={t('busyDays')} hint={t('peakHint')}>
                    <BarList
                        empty={empty}
                        bars={report.weekdays.map((row) => ({
                            key: String(row.weekday),
                            label: t(WEEKDAY_LABELS[row.weekday - 1]),
                            value: orders(row.orders),
                            size: row.orders,
                        }))}
                    />
                </Section>
            </div>
        </div>
    )
}
