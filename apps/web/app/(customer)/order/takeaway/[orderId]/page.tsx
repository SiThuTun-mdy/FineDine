'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { localizedText, type Translations } from '@restaurant-qr/shared'
import { Card, CardContent } from '@/components/ui/card'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import ErrorState from '@/components/states/ErrorState'
import { RowsSkeleton } from '@/components/states/Skeletons'
import { priceItems } from '@/lib/bill'
import { useFormat } from '@/lib/useFormat'

interface TakeawayOrder {
  status: string
  payment_status: string
  pickup_number: number
  restaurant_id: string
  restaurant: { name: string; tax_rate: number }
  order_items: { id: string; quantity: number; unit_price: number; menu_item: { name: string; translations?: Translations } }[]
}

const REFRESH_MS = 5000

function stateOf(order: TakeawayOrder) {
  if (order.status === 'CANCELLED') return order.payment_status === 'PAID' ? 'refundDue' : 'cancelled'
  if (order.status === 'COMPLETED') return 'collected'
  if (order.payment_status === 'UNPAID') return 'payAtCounter'
  if (order.status === 'PENDING') return 'waitingKitchen'
  return order.status === 'READY' ? 'ready' : 'preparing'
}

export default function TakeawayOrderPage() {
  const t = useTranslations('takeaway')
  const format = useFormat()
  const orderId = useParams().orderId as string
  const [order, setOrder] = useState<TakeawayOrder | null>(null)
  const [missing, setMissing] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let stopped = false
    const load = async () => {
      try {
        const response = await fetch(`/api/public/takeaway/${orderId}`, { cache: 'no-store' })
        if (stopped) return
        if (response.status === 404 || response.status === 400) setMissing(true)
        else if (response.ok) setOrder((await response.json()).data)
        setFailed(!response.ok)
      } catch {
        // Offline for a moment: the last state stays on screen
        setFailed(true)
      }
    }
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [orderId, attempt])

  if (missing) return <p className="p-8 text-center text-gray-500">{t('notFound')}</p>
  if (!order) {
    const retry = () => {
      setFailed(false)
      setAttempt((n) => n + 1)
    }
    if (failed) return <ErrorState onRetry={retry} className="min-h-dvh justify-center" />
    return <RowsSkeleton className="mx-auto max-w-md p-4" />
  }

  const state = stateOf(order)
  const bill = priceItems(order.order_items, order.restaurant.tax_rate)

  return (
    <div className="min-h-dvh bg-gray-50 p-4">
      <div className="flex justify-end">
        <LanguageSwitcher />
      </div>
      <div className="max-w-md mx-auto space-y-4 py-4 text-center">
        <h1 className="text-xl font-bold text-brand-blue">{order.restaurant.name}</h1>
        <Card>
          <CardContent className="py-6">
            <p className="text-sm text-gray-500">{t('yourNumber')}</p>
            <p id="pickup-number" className="text-6xl font-bold leading-[1.5] text-brand-orange">
              {format.number(order.pickup_number)}
            </p>
            <p id="takeaway-state" className="mt-3 text-lg font-medium text-brand-blue" role="status">
              {t(`states.${state}`)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4 text-sm space-y-1">
            {order.order_items.map((item) => (
              <div key={item.id} className="flex justify-between gap-3 text-left">
                <span className="min-w-0 break-words">
                  {format.number(item.quantity)}x {localizedText(item.menu_item, format.locale).name}
                </span>
                <span className="shrink-0">{format.money(item.unit_price * item.quantity)}</span>
              </div>
            ))}
            <div className="flex justify-between border-t pt-2">
              <span>{t('tax')}</span>
              <span>{format.money(bill.tax)}</span>
            </div>
            <div className="flex justify-between font-bold text-brand-blue">
              <span>{t('total')}</span>
              <span>{format.money(bill.total)}</span>
            </div>
          </CardContent>
        </Card>
        <Link href={`/${order.restaurant_id}/takeaway`} className="inline-flex min-h-11 items-center text-sm underline">
          {t('orderAgain')}
        </Link>
      </div>
    </div>
  )
}
