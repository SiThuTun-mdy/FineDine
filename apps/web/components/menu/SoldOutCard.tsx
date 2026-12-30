'use client'

import { useCallback, useEffect, useState } from 'react'
import type { MenuItem } from '@restaurant-qr/shared'
import { localizedText } from '@restaurant-qr/shared'
import { Ban } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { RowsSkeleton } from '@/components/states/Skeletons'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useFormat } from '@/lib/useFormat'

/** Managers and owners mark a dish sold out: guests still see it but cannot order it. */
export default function SoldOutCard({ restaurantId }: { restaurantId: string }) {
    const tr = useTranslations('app')
    const tState = useTranslations('state')
    const format = useFormat()
    const [items, setItems] = useState<MenuItem[] | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [savingId, setSavingId] = useState<string | null>(null)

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

    const toggle = async (item: MenuItem) => {
        setSavingId(item.id)
        setError(null)

        try {
            const response = await fetch(`/api/menu-items/${item.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ is_sold_out: !item.is_sold_out }),
            })
            if (!response.ok) throw new Error()

            await loadItems()
        } catch {
            setError(tr('updateItemFailed', { name: localizedText(item, format.locale).name }))
        }

        setSavingId(null)
    }

    const soldOutCount = items?.filter((item) => item.is_sold_out).length ?? 0

    return (
        <Card id="sold-out-card" className="mb-8">
            <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2 text-brand-blue">
                    <Ban aria-hidden="true" className="h-5 w-5 text-red-600" />
                    {tr('soldOutTitle')}
                    <span className="ml-auto text-sm font-normal text-gray-500">{tr('soldOutCount', { count: format.number(soldOutCount) })}</span>
                </CardTitle>
                <p className="text-sm text-gray-500">{tr('soldOutHint')}</p>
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
                            const name = localizedText(item, format.locale).name
                            return (
                                <li key={item.id} className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 py-2">
                                    {/* A long button label moves to its own line rather than squeeze the name */}
                                    <span className="min-w-[9rem] flex-1 break-words font-medium">
                                        {name}
                                        {!item.is_available && (
                                            <span className="ml-2 text-xs text-red-600">{tr('unavailable')}</span>
                                        )}
                                    </span>
                                    <Button
                                        size="sm"
                                        className="min-h-11"
                                        variant={item.is_sold_out ? 'destructive' : 'outline'}
                                        aria-pressed={item.is_sold_out}
                                        aria-label={tr('soldOutFor', { name })}
                                        disabled={savingId !== null}
                                        onClick={() => toggle(item)}
                                    >
                                        {item.is_sold_out ? tr('soldOut') : tr('markSoldOut')}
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
