'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { CheckCircle2, CircleX, Plus, UtensilsCrossed } from 'lucide-react'
import { useTranslations } from 'next-intl'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import BillCard from '@/components/order/BillCard'
import OrderConfirmation from '@/components/order/OrderConfirmation'
import OrderStatusCard, { type StatusCardItem } from '@/components/order/OrderStatusCard'
import ErrorState, { StaleNotice } from '@/components/states/ErrorState'
import { RowsSkeleton } from '@/components/states/Skeletons'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { priceItems } from '@/lib/bill'
import { createClient } from '@/lib/supabase/client'
import { useFormat } from '@/lib/useFormat'
import { useOrderPlace } from '@/lib/useOrderPlace'

interface TakeawayOrder {
    status: string
    payment_status: 'PAID' | 'UNPAID' | 'REFUNDED'
    pickup_number: number
    created_at: string
    restaurant_id: string
    restaurant: { name: string; tax_rate: number }
    order_items: StatusCardItem[]
}

/** The same fallback as the dine-in tracker, for when the live connection drops */
const FALLBACK_MS = 15_000

function stateOf(order: TakeawayOrder) {
    if (order.status === 'CANCELLED') return order.payment_status === 'PAID' ? 'refundDue' : 'cancelled'
    if (order.status === 'COMPLETED') return 'collected'
    if (order.payment_status === 'UNPAID') return 'payAtCounter'
    if (order.status === 'PENDING') return 'waitingKitchen'
    return order.status === 'READY' ? 'ready' : 'preparing'
}

export default function TakeawayOrderPage() {
    const t = useTranslations('takeaway')
    const tTracker = useTranslations('tracker')
    const tReceipt = useTranslations('receipt')
    const format = useFormat()
    const placeName = useOrderPlace()
    const router = useRouter()
    const orderId = useParams().orderId as string
    const [order, setOrder] = useState<TakeawayOrder | null>(null)
    const [missing, setMissing] = useState(false)
    const [failed, setFailed] = useState(false)
    const [showTracker, setShowTracker] = useState(false)
    const latestRequest = useRef(0)

    const load = useCallback(async () => {
        const request = ++latestRequest.current
        try {
            const response = await fetch(`/api/public/takeaway/${orderId}`, { cache: 'no-store' })
            const body = response.ok ? await response.json() : null
            // A slower, older answer must not undo a newer one
            if (request !== latestRequest.current) return
            if (response.status === 404 || response.status === 400) setMissing(true)
            else if (body) setOrder(body.data)
            setFailed(!response.ok)
        } catch {
            // Offline for a moment: the last state stays on screen
            if (request === latestRequest.current) setFailed(true)
        }
    }, [orderId])

    useEffect(() => {
        load()
        const supabase = createClient()
        // The database sends this when the order's status or payment changes
        const channel = supabase
            .channel(`takeaway:${orderId}`)
            .on('broadcast', { event: 'changed' }, () => load())
            // Reading again once connected catches a change made while connecting
            .subscribe((state) => {
                if (state === 'SUBSCRIBED') load()
            })
        const timer = setInterval(load, FALLBACK_MS)
        return () => {
            supabase.removeChannel(channel)
            clearInterval(timer)
        }
    }, [orderId, load])

    if (missing) {
        return (
            <div className="min-h-dvh flex items-center justify-center p-4 text-center">
                <div>
                    <UtensilsCrossed className="h-10 w-10 mx-auto text-gray-300 mb-3" />
                    <p className="text-gray-500">{t('notFound')}</p>
                </div>
            </div>
        )
    }
    if (!order) {
        const retry = () => {
            setFailed(false)
            load()
        }
        if (failed) return <ErrorState onRetry={retry} className="min-h-dvh justify-center" />
        return <RowsSkeleton rows={5} className="mx-auto max-w-md p-4 pt-16" />
    }

    const state = stateOf(order)
    const cancelled = order.status === 'CANCELLED'
    const menu = `/${order.restaurant_id}/takeaway`
    const place = placeName({ pickup_number: order.pickup_number })

    const pickup = (
        <Card className="border-brand-orange/30">
            <CardContent className="py-4 text-center">
                <p className="text-sm text-gray-500">{t('yourNumber')}</p>
                {/* Burmese digits hang below a line box as tall as the font */}
                <p id="pickup-number" className="text-5xl font-bold leading-[1.5] text-brand-orange">
                    {format.number(order.pickup_number)}
                </p>
                <p id="takeaway-state" className="mt-1 font-medium text-brand-blue" role="status">
                    {t(`states.${state}`)}
                </p>
            </CardContent>
        </Card>
    )

    // A cancelled order has nothing to confirm
    if (!showTracker && !cancelled) {
        return (
            <>
                {failed && <StaleNotice onRetry={load} />}
                <OrderConfirmation
                    orderId={orderId}
                    status={order.status}
                    restaurantName={order.restaurant.name}
                    place={place}
                    taxRate={order.restaurant.tax_rate}
                    items={order.order_items}
                    onTrack={() => setShowTracker(true)}
                >
                    {pickup}
                </OrderConfirmation>
            </>
        )
    }

    return (
        <div className="min-h-dvh bg-gradient-to-b from-brand-blue/5 via-white to-white p-4">
            {failed && <StaleNotice onRetry={load} />}
            <div className="max-w-md mx-auto space-y-4 py-6">
                <div className="flex justify-end">
                    <LanguageSwitcher />
                </div>
                {!cancelled && (
                    <div className="text-center animate-slide-up">
                        <div className="inline-flex items-center justify-center h-16 w-16 rounded-full bg-emerald-100 mb-3 shadow-md">
                            <CheckCircle2 className="h-8 w-8 text-emerald-600" />
                        </div>
                        <h1 className="text-2xl font-bold text-brand-blue">{tTracker('orderPlaced')}</h1>
                        <p className="text-sm text-gray-500 mt-0.5">{tTracker('orderPlacedBody')}</p>
                        <button
                            type="button"
                            onClick={() => setShowTracker(false)}
                            className="mt-1 min-h-11 text-sm font-medium text-brand-orange hover:underline"
                        >
                            {tTracker('viewConfirmed')}
                        </button>
                    </div>
                )}

                {pickup}

                {cancelled ? (
                    <Card className="animate-slide-up border-red-200 bg-red-50">
                        <CardContent className="py-10 text-center">
                            <div className="inline-flex items-center justify-center h-14 w-14 rounded-full bg-red-100 mb-4">
                                <CircleX className="h-7 w-7 text-red-500" />
                            </div>
                            <h2 className="text-lg font-bold text-red-800 mb-6">{tTracker('cancelledTitle')}</h2>
                            <Button className="w-full bg-brand-blue hover:bg-brand-blue/90" size="lg" onClick={() => router.push(menu)}>
                                {tTracker('backToMenu')}
                            </Button>
                        </CardContent>
                    </Card>
                ) : (
                    <>
                        <OrderStatusCard
                            title={`${place} · ${format.time(order.created_at)}`}
                            status={order.status}
                            items={order.order_items}
                        />
                        <Button className="w-full bg-brand-orange hover:bg-brand-orange/90" size="lg" onClick={() => router.push(menu)}>
                            <Plus className="h-4 w-4 mr-2" />
                            {tTracker('orderMore')}
                        </Button>
                        <BillCard
                            bill={priceItems(order.order_items, order.restaurant.tax_rate)}
                            taxRate={order.restaurant.tax_rate}
                            payment={order.payment_status}
                        />
                        <p className="text-center text-sm text-gray-500">{order.restaurant.name} · {tReceipt('orderNumber')} #{orderId.slice(0, 8).toUpperCase()}</p>
                    </>
                )}
            </div>
        </div>
    )
}
