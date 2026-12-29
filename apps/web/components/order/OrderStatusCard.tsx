'use client'

import { BellRing, CheckCircle2, ChefHat, CircleX, Clock, Flame, PackageCheck } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { localizedText, type Translations } from '@restaurant-qr/shared'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useFormat } from '@/lib/useFormat'

export interface StatusCardItem {
    id: string
    quantity: number
    unit_price: number
    menu_item: { name: string; translations?: Translations }
}

const STATUS_STEPS = ['PENDING', 'ACCEPTED', 'PREPARING', 'READY', 'COMPLETED'] as const

const STATUS_META: Record<string, { icon: typeof Clock; badge: string; iconWrap: string }> = {
    PENDING: { icon: Clock, badge: 'bg-yellow-100 text-yellow-800', iconWrap: 'bg-yellow-100 text-yellow-700' },
    ACCEPTED: { icon: ChefHat, badge: 'bg-blue-100 text-blue-800', iconWrap: 'bg-blue-100 text-blue-700' },
    PREPARING: { icon: Flame, badge: 'bg-orange-100 text-orange-800', iconWrap: 'bg-orange-100 text-orange-700' },
    READY: { icon: BellRing, badge: 'bg-emerald-100 text-emerald-800', iconWrap: 'bg-emerald-100 text-emerald-700' },
    COMPLETED: { icon: PackageCheck, badge: 'bg-gray-100 text-gray-800', iconWrap: 'bg-gray-100 text-gray-600' },
    CANCELLED: { icon: CircleX, badge: 'bg-red-100 text-red-800', iconWrap: 'bg-red-100 text-red-700' },
}

interface Props {
    title: string
    status: string
    items: StatusCardItem[]
    animationDelayMs?: number
    /** Extra lines under the progress steps */
    children?: React.ReactNode
}

/** One order and how far it has got. Dine-in and take-away share it. */
export default function OrderStatusCard({ title, status, items, animationDelayMs = 0, children }: Props) {
    const format = useFormat()
    const t = useTranslations('tracker')
    const tStatus = useTranslations('orderStatus')
    const meta = STATUS_META[status]
    const StatusIcon = meta.icon
    const currentStepIndex = STATUS_STEPS.indexOf(status as (typeof STATUS_STEPS)[number])

    return (
        <Card className="overflow-hidden animate-slide-up" style={{ animationDelay: `${animationDelayMs}ms`, animationFillMode: 'backwards' }}>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 p-4 pb-3">
                <div className="flex items-center gap-3">
                    <div className={`relative flex items-center justify-center h-9 w-9 rounded-full ${meta.iconWrap}`}>
                        {status === 'PREPARING' && <span className="absolute inset-0 rounded-full animate-pulse-glow" />}
                        <StatusIcon className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-base">{title}</CardTitle>
                </div>
                <Badge className={meta.badge} aria-label={t('statusLabel', { status: tStatus(status) })}>
                    {tStatus(status)}
                </Badge>
            </CardHeader>
            <CardContent className="p-4 pt-0">
                <div className="space-y-1 text-sm mb-4">
                    {items.map((item) => (
                        <div key={item.id} className="flex justify-between gap-3">
                            <span className="min-w-0 break-words">
                                {format.number(item.quantity)}x {localizedText(item.menu_item, format.locale).name}
                            </span>
                            <span className="shrink-0">{format.money(item.unit_price * item.quantity)}</span>
                        </div>
                    ))}
                </div>
                {status !== 'CANCELLED' ? (
                    <div className="flex justify-between max-[359px]:flex-col max-[359px]:gap-2" role="list" aria-label={t('progress')}>
                        {STATUS_STEPS.map((step, stepIdx) => {
                            const StepIcon = STATUS_META[step].icon
                            const isDone = currentStepIndex > stepIdx
                            const isCurrent = currentStepIndex === stepIdx
                            return (
                                <div
                                    key={step}
                                    role="listitem"
                                    aria-current={isCurrent ? 'step' : undefined}
                                    className="flex min-w-0 flex-1 flex-col items-center gap-1 max-[359px]:flex-row max-[359px]:gap-2"
                                >
                                    <div className="flex items-center w-full max-[359px]:w-auto">
                                        <div
                                            className={`h-0.5 flex-1 max-[359px]:hidden ${
                                                stepIdx === 0 ? 'opacity-0' : isDone || isCurrent ? 'bg-brand-blue' : 'bg-gray-200'
                                            }`}
                                        />
                                        <div
                                            className={`flex items-center justify-center h-7 w-7 shrink-0 rounded-full border-2 transition-colors ${
                                                isDone
                                                    ? 'bg-brand-blue border-brand-blue text-white'
                                                    : isCurrent
                                                      ? 'border-brand-orange text-brand-orange bg-white'
                                                      : 'border-gray-200 text-gray-300 bg-white'
                                            }`}
                                        >
                                            {isDone ? <CheckCircle2 className="h-3.5 w-3.5" /> : <StepIcon className="h-3.5 w-3.5" />}
                                        </div>
                                        <div
                                            className={`h-0.5 flex-1 max-[359px]:hidden ${
                                                stepIdx === STATUS_STEPS.length - 1 ? 'opacity-0' : isDone ? 'bg-brand-blue' : 'bg-gray-200'
                                            }`}
                                        />
                                    </div>
                                    <span
                                        className={`max-w-full break-words text-center text-[11px] font-medium max-[359px]:text-sm ${
                                            isCurrent ? 'text-brand-orange' : isDone ? 'text-brand-blue' : 'text-gray-400'
                                        }`}
                                    >
                                        {tStatus(step)}
                                    </span>
                                </div>
                            )
                        })}
                    </div>
                ) : (
                    <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 rounded-md px-3 py-2">
                        <CircleX className="h-4 w-4 shrink-0" />
                        {t('wasCancelled')}
                    </div>
                )}
                {children}
            </CardContent>
        </Card>
    )
}
