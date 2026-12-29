'use client'

import { useTranslations } from 'next-intl'
import { useFormat } from '@/lib/useFormat'

export interface PlacedOrder {
    table?: { table_number: number } | null
    pickup_number?: number | null
}

/** Where an order goes: "Table 3", or "Take away #12" for one without a table. */
export function useOrderPlace() {
    const tr = useTranslations('app')
    const format = useFormat()

    return (order: PlacedOrder) =>
        order.table
            ? tr('table', { number: format.number(order.table.table_number) })
            : tr('takeawayNumber', { number: format.number(order.pickup_number ?? 0) })
}
