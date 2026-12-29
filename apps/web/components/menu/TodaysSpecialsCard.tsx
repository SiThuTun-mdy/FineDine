'use client'

import { RowsSkeleton } from '@/components/states/Skeletons'
import { useCallback, useEffect, useState } from 'react'
import type { MenuItem } from '@restaurant-qr/shared'
import { Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { toLocalDate } from '@/lib/todaysSpecials'
import { useTranslations } from 'next-intl'
import { useFormat } from '@/lib/useFormat'
import { localizedText } from '@restaurant-qr/shared'

interface TodaysSpecialsCardProps {
    restaurantId: string
}

export default function TodaysSpecialsCard({ restaurantId }: TodaysSpecialsCardProps) {
    const tr = useTranslations('app')
    const tState = useTranslations('state')
    const format = useFormat()
    const [items, setItems] = useState<MenuItem[] | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [savingId, setSavingId] = useState<string | null>(null)
    const today = toLocalDate(new Date())

    const loadItems = useCallback(async () => {
        try {
            const response = await fetch(`/api/menu-items?restaurant_id=${restaurantId}`)
            if (!response.ok) throw new Error()

            const { data } = (await response.json()) as { data: MenuItem[] }
            setItems(data)
        } catch {
            setError(tr('menuLoadFailed'))
        }
    }, [restaurantId])

    useEffect(() => {
        loadItems()
    }, [loadItems])

    const toggleSpecial = async (item: MenuItem) => {
        setSavingId(item.id)
        setError(null)

        try {
            const response = await fetch(`/api/menu-items/${item.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ special_date: item.special_date === today ? null : today }),
            })
            if (!response.ok) throw new Error()

            await loadItems()
        } catch {
            setError(tr('updateItemFailed', { name: localizedText(item, format.locale).name }))
        }

        setSavingId(null)
    }

    const specialCount = items?.filter((item) => item.special_date === today).length ?? 0

    return (
        <Card className="mb-8">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-brand-blue">
                    <Star aria-hidden="true" className="h-5 w-5 text-brand-orange" />
                    {tr('specials')}
                    <span className="ml-auto text-sm font-normal text-gray-500">{tr('selected', { count: format.number(specialCount) })}</span>
                </CardTitle>
            </CardHeader>
            <CardContent>
                {error && (
                    <p role="alert" className="mb-3 text-sm text-red-600">
                        {error}
                        {!items && (
                            <Button size="sm" variant="outline" className="ml-2" onClick={() => { setError(null); loadItems() }}>
                                {tState('retry')}
                            </Button>
                        )}
                    </p>
                )}
                {!items ? (
                    !error && <RowsSkeleton />
                ) : items.length === 0 ? (
                    <p className="text-sm text-gray-500">{tr('noMenuItems')}</p>
                ) : (
                    <ul className="max-h-80 divide-y overflow-y-auto">
                        {items.map((item) => {
                            const isSpecial = item.special_date === today
                            return (
                                <li key={item.id} className="flex items-center gap-3 py-2">
                                    <span className="min-w-0 flex-1 break-words font-medium">
                                        {localizedText(item, format.locale).name}
                                        {!item.is_available && (
                                            <span className="ml-2 text-xs text-red-600">{tr('unavailable')}</span>
                                        )}
                                    </span>
                                    <Button
                                        size="sm"
                                        variant={isSpecial ? 'default' : 'outline'}
                                        aria-pressed={isSpecial}
                                        aria-label={tr('specialFor', { name: localizedText(item, format.locale).name })}
                                        disabled={savingId !== null}
                                        onClick={() => toggleSpecial(item)}
                                    >
                                        {isSpecial ? tr('special') : tr('add')}
                                    </Button>
                                </li>
                            )
                        })}
                    </ul>
                )}
            </CardContent>
        </Card>
    )
}
