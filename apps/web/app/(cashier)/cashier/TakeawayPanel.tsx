'use client'

import { useState } from 'react'
import { ShoppingBag } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { localizedText, type Translations } from '@restaurant-qr/shared'
import ErrorState, { StaleNotice } from '@/components/states/ErrorState'
import { RowsSkeleton } from '@/components/states/Skeletons'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useLoad } from '@/hooks/useLoad'
import { useRealtimeWithPolling } from '@/hooks/useRealtimeWithPolling'
import { priceItems } from '@/lib/bill'
import { createClient } from '@/lib/supabase/client'
import { useFormat } from '@/lib/useFormat'
import { useServerMessage } from '@/lib/useServerMessage'

interface TakeawayOrder {
  id: string
  status: string
  payment_status: string
  pickup_number: number
  customer_name: string | null
  created_at: string
  order_items: { id: string; quantity: number; unit_price: number; menu_item: { name: string; translations?: Translations } }[]
  payments: { id: string; payment_status: string; total_amount: number }[]
}

const METHODS = [
  ['CASH', 'cash'],
  ['CARD', 'card'],
  ['DIGITAL_WALLET', 'wallet'],
] as const

/** What the guest handed over, which is what a refund gives back. */
const paidAmount = (order: TakeawayOrder) =>
  order.payments.find((p) => p.payment_status === 'COMPLETED')?.total_amount

/** Unpaid orders older than this were most likely abandoned. */
const UNPAID_WINDOW_MS = 24 * 60 * 60 * 1000

export default function TakeawayPanel({ taxRate, onPaymentsChanged }: { taxRate: number; onPaymentsChanged: () => void }) {
  const t = useTranslations('takeaway')
  const format = useFormat()
  const say = useServerMessage()
  const [orders, setOrders] = useState<TakeawayOrder[]>([])
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { status, stale, reload, retry } = useLoad(async () => {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data: profile } = await supabase.from('profiles').select('restaurant_id').eq('id', user.id).single().throwOnError()
    if (!profile?.restaurant_id) return

    const since = new Date(Date.now() - UNPAID_WINDOW_MS).toISOString()
    const { data } = await supabase
      .from('orders')
      .select(
        `id, status, payment_status, pickup_number, customer_name, created_at,
         order_items(id, quantity, unit_price, menu_item:menu_items(name, translations)),
         payments(id, payment_status, total_amount)`
      )
      .eq('restaurant_id', profile.restaurant_id)
      .eq('order_type', 'TAKEAWAY')
      // Unpaid from today, plus everything paid that is still to be handed over or refunded
      .or(
        `and(payment_status.eq.UNPAID,status.eq.PENDING,created_at.gte.${since}),and(payment_status.eq.PAID,status.neq.COMPLETED)`
      )
      .order('created_at', { ascending: true })
      .throwOnError()

    setOrders(data as unknown as TakeawayOrder[])
  })

  useRealtimeWithPolling({ channelName: 'cashier-takeaway', table: 'orders', onChange: reload })

  const send = async (url: string, body: unknown) => {
    setBusy(true)
    setError(null)
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!response.ok) setError((await response.json()).error?.message ?? t('failed'))
    } catch {
      setError(t('failed'))
    }
    await reload()
    onPaymentsChanged()
    setBusy(false)
  }

  const toPay = orders.filter((o) => o.payment_status === 'UNPAID')
  const ready = orders.filter((o) => o.payment_status === 'PAID' && o.status === 'READY')
  const refundDue = orders.filter((o) => o.payment_status === 'PAID' && o.status === 'CANCELLED')

  // A failed or unfinished load must not look like "no take-away orders"
  if (status !== 'ready') {
    return (
      <Card className="mb-6">
        <CardContent className="p-4">
          {status === 'error' ? <ErrorState onRetry={retry} /> : <RowsSkeleton rows={1} />}
        </CardContent>
      </Card>
    )
  }
  if (!toPay.length && !ready.length && !refundDue.length && !error && !stale) return null

  const card = (order: TakeawayOrder, actions: React.ReactNode) => (
    <div key={order.id} data-pickup={order.pickup_number} className="p-4 border rounded-lg space-y-2">
      <div className="flex justify-between gap-2 flex-wrap">
        <span className="min-w-0 break-words font-medium">
          #{format.number(order.pickup_number)}
          {order.customer_name && ` · ${order.customer_name}`}
          <span className="ml-2 text-sm text-gray-500">{format.time(order.created_at)}</span>
        </span>
        <span className="font-bold text-brand-blue">{format.money(paidAmount(order) ?? priceItems(order.order_items, taxRate).total)}</span>
      </div>
      <p className="text-sm text-gray-600">
        {order.order_items
          .map((i) => `${format.number(i.quantity)}x ${localizedText(i.menu_item, format.locale).name}`)
          .join(', ')}
      </p>
      <div className="flex gap-2 flex-wrap">{actions}</div>
    </div>
  )

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-brand-blue">
          <ShoppingBag className="h-5 w-5" />
          {t('takeAway')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {stale && <StaleNotice onRetry={reload} />}
        {error && <p className="text-sm text-red-600" role="alert">{say(error)}</p>}

        {toPay.length > 0 && (
          <section id="takeaway-to-pay" className="space-y-2">
            <h3 className="font-medium">{t('toPay')}</h3>
            {toPay.map((order) => {
              const bill = priceItems(order.order_items, taxRate)
              return card(
                order,
                <>
                  {METHODS.map(([method, label]) => (
                    <Button
                      key={method}
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        send('/api/payments/process', {
                          order_id: order.id,
                          amount: bill.total,
                          tax_amount: bill.tax,
                          discount_amount: 0,
                          payment_method: method,
                        })
                      }
                    >
                      {t(label)}
                    </Button>
                  ))}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => send(`/api/orders/${order.id}/status`, { status: 'CANCELLED' })}
                  >
                    {t('cancelOrder')}
                  </Button>
                </>
              )
            })}
          </section>
        )}

        {ready.length > 0 && (
          <section id="takeaway-ready" className="space-y-2">
            <h3 className="font-medium">{t('readyForPickup')}</h3>
            {ready.map((order) =>
              card(
                order,
                <Button size="sm" disabled={busy} onClick={() => send(`/api/orders/${order.id}/status`, { status: 'COMPLETED' })}>
                  {t('handedOver')}
                </Button>
              )
            )}
          </section>
        )}

        {refundDue.length > 0 && (
          <section id="takeaway-refunds" className="space-y-2">
            <h3 className="font-medium text-red-700">{t('refundDue')}</h3>
            {refundDue.map((order) => {
              const payment = order.payments.find((p) => p.payment_status === 'COMPLETED')
              const reason = reasons[order.id] ?? ''
              return card(
                order,
                payment && (
                  <>
                    <Input
                      className="max-w-xs"
                      value={reason}
                      placeholder={t('refundReason')}
                      aria-label={t('refundReason')}
                      onChange={(e) => setReasons({ ...reasons, [order.id]: e.target.value })}
                    />
                    <Button
                      size="sm"
                      disabled={busy || !reason.trim()}
                      onClick={() => send(`/api/payments/${payment.id}/refund`, { reason })}
                    >
                      {t('refund')}
                    </Button>
                  </>
                )
              )
            })}
          </section>
        )}
      </CardContent>
    </Card>
  )
}
