'use client'

import { useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import OrderConfirmation from '@/components/order/OrderConfirmation'
import { UtensilsCrossed } from 'lucide-react'
import OrderTracker from '@/app/(customer)/[restaurantId]/[tableNumber]/OrderTracker'
import { useFormat } from '@/lib/useFormat'
import { useTranslations } from 'next-intl'
import ErrorState from '@/components/states/ErrorState'
import { RowsSkeleton } from '@/components/states/Skeletons'
import { useLoad } from '@/hooks/useLoad'
import type { Translations } from '@restaurant-qr/shared'

interface OrderItem {
    id: string
    quantity: number
    unit_price: number
    menu_item: { name: string; translations?: Translations }
}

interface OrderData {
    id: string
    status: string
    payment_status: string
    created_at: string
    restaurant_id: string
    table: { id: string; table_number: number; name: string | null }
    restaurant: { name: string; tax_rate: number }
    order_items: OrderItem[]
}

export default function OrderConfirmationPage() {
    const format = useFormat()
    const t = useTranslations('receipt')
    const tMenu = useTranslations('menu')
    const params = useParams()
    const router = useRouter()
    const orderId = params.orderId as string

    const [order, setOrder] = useState<OrderData | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [showTracker, setShowTracker] = useState(false)

    const { status, retry } = useLoad(async () => {
        const res = await fetch(`/api/public/orders/${orderId}`)
        const data = await res.json()
        // Only a refused or unknown order is "not found"; anything else can be tried again
        if (res.status >= 400 && res.status < 500) {
            setError((format.locale === 'en' && data.error?.message) || t('notFound'))
            return
        }
        if (!res.ok) throw new Error(`Request failed: ${res.status}`)
        setError(null)
        setOrder(data.data)
    }, [orderId])

    if (status === 'loading') return <RowsSkeleton rows={5} className="mx-auto max-w-lg p-4 pt-16" />
    if (status === 'error') return <ErrorState onRetry={retry} className="min-h-dvh justify-center" />

    if (error || !order) {
        return (
            <div className="min-h-dvh flex items-center justify-center bg-gradient-to-b from-brand-blue/5 to-transparent">
                <div className="text-center px-4">
                    <UtensilsCrossed className="h-10 w-10 mx-auto text-gray-300 mb-3" />
                    <h1 className="text-2xl font-bold mb-2">{t('notFound')}</h1>
                    <p className="text-gray-500">{error || t('expired')}</p>
                </div>
            </div>
        )
    }

    const tableName = order.table.name || tMenu('table', { number: format.number(order.table.table_number) })

    // Show OrderTracker when Track Order is clicked
    if (showTracker) {
        return (
            <OrderTracker
                restaurantId={order.restaurant_id}
                tableId={order.table.id}
                tableNumber={order.table.table_number.toString()}
                onOrderMore={() =>
                    router.push(`/${order.restaurant_id}/${order.table.table_number}?menu=1`)
                }
                showConfirmation={true}
                orderId={orderId}
            />
        )
    }

    return (
        <OrderConfirmation
            orderId={orderId}
            status={order.status}
            restaurantName={order.restaurant.name}
            place={tableName}
            taxRate={order.restaurant.tax_rate}
            items={order.order_items}
            onTrack={() => setShowTracker(true)}
        />
    )
}
