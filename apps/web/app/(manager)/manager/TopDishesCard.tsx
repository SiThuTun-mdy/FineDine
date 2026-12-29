'use client'

import { RowsSkeleton } from '@/components/states/Skeletons'
import { useEffect, useState } from 'react'
import { Flame } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { TopDish } from '@/lib/services/topDishesService'
import { getPeriodStarts } from '@/lib/topDishesPeriods'
import { useTranslations } from 'next-intl'
import { useFormat } from '@/lib/useFormat'
import { localizedText } from '@restaurant-qr/shared'

interface TopDishesCardProps {
    restaurantId: string
    // Changing this value reloads the list, e.g. when the orders change
    refreshKey?: unknown
}

type TopDishes = Record<'week' | 'month', TopDish[]>

const PERIODS = [
    { value: 'week', label: 'thisWeek', empty: 'noDishesWeek' },
    { value: 'month', label: 'thisMonth', empty: 'noDishesMonth' },
] as const

export default function TopDishesCard({ restaurantId, refreshKey }: TopDishesCardProps) {
    const tr = useTranslations('app')
    const format = useFormat()
    const [topDishes, setTopDishes] = useState<TopDishes | null>(null)
    const [failed, setFailed] = useState(false)

    useEffect(() => {
        let cancelled = false

        const load = async () => {
            const { weekStart, monthStart } = getPeriodStarts(new Date())
            const query = new URLSearchParams({
                weekStart: weekStart.toISOString(),
                monthStart: monthStart.toISOString(),
            })

            try {
                const response = await fetch(`/api/restaurants/${restaurantId}/top-dishes?${query}`)
                if (!response.ok) throw new Error(`Request failed: ${response.status}`)

                const { data } = (await response.json()) as { data: TopDishes }
                if (cancelled) return

                setTopDishes(data)
                setFailed(false)
            } catch {
                if (!cancelled) setFailed(true)
            }
        }

        load()

        return () => {
            cancelled = true
        }
    }, [restaurantId, refreshKey])

    return (
        <Card className="mb-8">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-brand-blue">
                    <Flame aria-hidden="true" className="h-5 w-5 text-brand-orange" />
                    {tr('topDishes')}
                </CardTitle>
            </CardHeader>
            <CardContent>
                <Tabs defaultValue="week">
                    <TabsList>
                        {PERIODS.map((period) => (
                            <TabsTrigger key={period.value} value={period.value}>
                                {tr(period.label)}
                            </TabsTrigger>
                        ))}
                    </TabsList>

                    {PERIODS.map((period) => (
                        <TabsContent key={period.value} value={period.value}>
                            {failed ? (
                                <p role="alert" className="py-4 text-sm text-red-600">
                                    {tr('topDishesFailed')}
                                </p>
                            ) : !topDishes ? (
                                <RowsSkeleton className="py-4" />
                            ) : topDishes[period.value].length === 0 ? (
                                <p className="py-4 text-sm text-gray-500">{tr(period.empty)}</p>
                            ) : (
                                <ol className="divide-y">
                                    {topDishes[period.value].map((dish, index) => (
                                        <li key={dish.menuItemId} className="flex items-center gap-3 py-3">
                                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-orange/10 text-sm font-bold text-brand-orange">
                                                {format.number(index + 1)}
                                            </span>
                                            <span className="min-w-0 flex-1 break-words font-medium">{localizedText(dish, format.locale).name}</span>
                                            <span className="text-sm text-gray-500">{tr('ordered', { count: format.number(dish.quantity) })}</span>
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </TabsContent>
                    ))}
                </Tabs>
            </CardContent>
        </Card>
    )
}
