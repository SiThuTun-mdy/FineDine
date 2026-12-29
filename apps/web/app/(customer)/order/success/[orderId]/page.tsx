'use client'

import { useState } from 'react'
import { useParams } from 'next/navigation'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
    CheckCircle2,
    MapPin,
    UtensilsCrossed,
    ThumbsUp,
    MessageSquare,
    Loader2,
    Star,
} from 'lucide-react'
import Link from 'next/link'
import { calculateBill, chargeableOrders } from '@/lib/bill'
import { useFormat } from '@/lib/useFormat'
import { useTranslations } from 'next-intl'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import ErrorState from '@/components/states/ErrorState'
import { RowsSkeleton } from '@/components/states/Skeletons'
import { useLoad } from '@/hooks/useLoad'
import { localizedText, type Translations } from '@restaurant-qr/shared'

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
    bill: {
        orders: {
            id: string
            status: string
            payment_status: string
            created_at: string
            order_items: OrderItem[]
        }[]
    } | null
}

export default function PaymentSuccessPage() {
    const format = useFormat()
    const t = useTranslations('receipt')
    const tRating = useTranslations('rating')
    const tPayment = useTranslations('paymentStatus')
    const tMenu = useTranslations('menu')
    const tTracker = useTranslations('tracker')
    const params = useParams()
    const orderId = params.orderId as string

    const [order, setOrder] = useState<OrderData | null>(null)
    const [error, setError] = useState<string | null>(null)

    // Rating state
    const [overallRating, setOverallRating] = useState<number | null>(null)
    const [foodQuality, setFoodQuality] = useState<number | null>(null)
    const [serviceRating, setServiceRating] = useState<number | null>(null)
    const [feedback, setFeedback] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [rated, setRated] = useState(false)
    const [ratingError, setRatingError] = useState<string | null>(null)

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

    const handleRateSubmit = async () => {
        if (!overallRating) {
            setRatingError(tRating('selectOverall'))
            return
        }

        setSubmitting(true)
        setRatingError(null)

        try {
            const res = await fetch(`/api/orders/${orderId}/rate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    order_id: orderId,
                    overall_rating: overallRating,
                    food_quality_rating: foodQuality || undefined,
                    service_rating: serviceRating || undefined,
                    feedback_text: feedback.trim() || undefined,
                }),
            })

            const data = await res.json()

            if (!res.ok) {
                setRatingError((format.locale === 'en' && data.error?.message) || tRating('failed'))
                return
            }

            setRated(true)
        } catch {
            setRatingError(tRating('wentWrong'))
        } finally {
            setSubmitting(false)
        }
    }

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

    // The payment covers every order on the bill, not only the one in the URL
    const paidOrders = chargeableOrders(order.bill?.orders ?? [order]).sort((a, b) =>
        a.created_at.localeCompare(b.created_at)
    )
    const { subtotal, tax: taxAmount, total } = calculateBill(paidOrders, order.restaurant.tax_rate)

    const tableName = order.table.name || tMenu('table', { number: format.number(order.table.table_number) })

    return (
        <div className="min-h-dvh bg-gradient-to-b from-brand-blue/5 via-white to-white p-4">
            <div className="max-w-lg mx-auto py-4 space-y-4 animate-slide-up">
                <div className="flex justify-end">
                    <LanguageSwitcher />
                </div>
                {/* Success Header */}
                <div className="text-center">
                    <div className="inline-flex items-center justify-center h-16 w-16 rounded-full bg-emerald-100 mb-4 shadow-md">
                        <CheckCircle2 className="h-8 w-8 text-emerald-600" />
                    </div>
                    <h1 className="text-2xl font-bold text-brand-blue">{tTracker('paymentSuccessful')}</h1>
                    <p className="text-gray-500 mt-1">
                        {tTracker('thanksPayment')}
                    </p>
                </div>

                {/* Order Number */}
                <Card className="border-brand-blue/20">
                    <CardContent className="py-4">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-xs text-gray-500 uppercase tracking-wide">{t('orderNumber')}</p>
                                <p className="text-lg font-bold text-brand-blue mt-0.5">
                                    #{orderId.slice(0, 8).toUpperCase()}
                                </p>
                            </div>
                            <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200">
                                {tPayment('PAID')}
                            </Badge>
                        </div>
                    </CardContent>
                </Card>

                {/* Table Info */}
                <Card>
                    <CardContent className="py-4">
                        <div className="flex items-center gap-3">
                            <div className="flex items-center justify-center h-10 w-10 rounded-full bg-brand-blue/10 text-brand-blue shrink-0">
                                <MapPin className="h-5 w-5" />
                            </div>
                            <div>
                                <p className="text-sm text-gray-500">{order.restaurant.name}</p>
                                <p className="font-medium">{tableName}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Order Summary */}
                <Card>
                    <CardContent className="py-4">
                        <h3 className="font-semibold text-brand-blue mb-3">{t('billSummary')}</h3>
                        <div className="space-y-2">
                            {paidOrders.flatMap((paidOrder) => paidOrder.order_items).map((item) => (
                                <div key={item.id} className="flex justify-between gap-3 text-sm">
                                    <span className="min-w-0 break-words text-gray-700">
                                        {format.number(item.quantity)}× {localizedText(item.menu_item, format.locale).name}
                                    </span>
                                    <span className="shrink-0 font-medium">
                                        {format.money((item.unit_price * item.quantity))}
                                    </span>
                                </div>
                            ))}
                        </div>
                        <div className="border-t border-gray-100 mt-3 pt-3 space-y-2">
                            <div className="flex justify-between text-sm">
                                <span className="text-gray-600">{t('subtotal')}</span>
                                <span>{format.money(subtotal)}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                                <span className="text-gray-600">{t('tax', { rate: format.number(order.restaurant.tax_rate * 100, 1) })}</span>
                                <span>{format.money(taxAmount)}</span>
                            </div>
                            <div className="flex justify-between font-bold text-brand-blue pt-2 border-t border-gray-100">
                                <span>{t('totalPaid')}</span>
                                <span>{format.money(total)}</span>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Rating Section */}
                {!rated ? (
                    <Card className="border-brand-orange/30">
                        <CardContent className="py-4">
                            <div className="flex items-center gap-2 mb-4">
                                <ThumbsUp className="h-5 w-5 text-brand-orange" />
                                <h3 className="font-semibold text-brand-blue">{tRating('title')}</h3>
                            </div>

                            <div className="space-y-4">
                                {/* Overall Rating */}
                                <div>
                                    <label className="text-sm font-medium text-gray-700 flex items-center gap-1.5 mb-2">
                                        <Star className="h-4 w-4 text-brand-orange" />
                                        {tRating('overall')}
                                    </label>
                                    <div className="flex flex-wrap">
                                        {[1, 2, 3, 4, 5].map((star) => (
                                            <button
                                                key={star}
                                                type="button"
                                                onClick={() => setOverallRating(star)}
                                                aria-label={tRating('stars', { label: tRating('overall'), count: format.number(star) })}
                                                className="flex h-11 w-11 items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange rounded"
                                            >
                                                <Star
                                                    className={`h-7 w-7 transition-colors ${
                                                        star <= (overallRating ?? 0)
                                                            ? 'fill-brand-orange text-brand-orange'
                                                            : 'fill-gray-200 text-gray-300'
                                                    }`}
                                                />
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Food Quality */}
                                <div>
                                    <label className="text-sm font-medium text-gray-700 mb-2 block">
                                        {tRating('food')}
                                    </label>
                                    <div className="flex flex-wrap">
                                        {[1, 2, 3, 4, 5].map((star) => (
                                            <button
                                                key={star}
                                                type="button"
                                                onClick={() => setFoodQuality(star)}
                                                aria-label={tRating('stars', { label: tRating('food'), count: format.number(star) })}
                                                className="flex h-11 w-11 items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange rounded"
                                            >
                                                <Star
                                                    className={`h-5 w-5 transition-colors ${
                                                        star <= (foodQuality ?? 0)
                                                            ? 'fill-brand-orange text-brand-orange'
                                                            : 'fill-gray-200 text-gray-300'
                                                    }`}
                                                />
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Service Rating */}
                                <div>
                                    <label className="text-sm font-medium text-gray-700 mb-2 block">
                                        {tRating('service')}
                                    </label>
                                    <div className="flex flex-wrap">
                                        {[1, 2, 3, 4, 5].map((star) => (
                                            <button
                                                key={star}
                                                type="button"
                                                onClick={() => setServiceRating(star)}
                                                aria-label={tRating('stars', { label: tRating('service'), count: format.number(star) })}
                                                className="flex h-11 w-11 items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange rounded"
                                            >
                                                <Star
                                                    className={`h-5 w-5 transition-colors ${
                                                        star <= (serviceRating ?? 0)
                                                            ? 'fill-brand-orange text-brand-orange'
                                                            : 'fill-gray-200 text-gray-300'
                                                    }`}
                                                />
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Feedback */}
                                <div>
                                    <label className="text-sm font-medium text-gray-700 flex items-center gap-1.5 mb-1.5">
                                        <MessageSquare className="h-4 w-4" />
                                        {tRating('feedback')}
                                    </label>
                                    <textarea
                                        value={feedback}
                                        onChange={(e) => setFeedback(e.target.value)}
                                        placeholder={tRating('feedbackPlaceholder')}
                                        rows={3}
                                        maxLength={500}
                                        className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-orange/50 focus:border-brand-orange resize-none"
                                    />
                                    <p className="text-xs text-gray-400 mt-1 text-right">
                                        {format.number(feedback.length)}/{format.number(500)}
                                    </p>
                                </div>

                                {ratingError && (
                                    <p className="text-sm text-red-600 bg-red-50 rounded-md px-3 py-2" role="alert">
                                        {ratingError}
                                    </p>
                                )}
                            </div>

                            <div className="flex flex-col-reverse gap-3 pt-4 min-[360px]:flex-row">
                                <Button
                                    variant="outline"
                                    onClick={() => setRated(true)}
                                    className="flex-1"
                                >
                                    {tRating('skip')}
                                </Button>
                                <Button
                                    onClick={handleRateSubmit}
                                    disabled={submitting || !overallRating}
                                    className="flex-1 bg-brand-orange hover:bg-brand-orange/90"
                                >
                                    {submitting ? (
                                        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin mr-2" />
                                    ) : null}
                                    {tRating('submit')}
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                ) : (
                    <Card className="border-emerald-200 bg-emerald-50">
                        <CardContent className="py-6 text-center">
                            <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-emerald-100 mb-3">
                                <ThumbsUp className="h-6 w-6 text-emerald-600" />
                            </div>
                            <h3 className="font-semibold text-emerald-800">{tRating('thanks')}</h3>
                            <p className="text-sm text-emerald-600 mt-1">
                                {tRating('thanksBody')}
                            </p>
                        </CardContent>
                    </Card>
                )}

                {/* Back to Menu Button */}
                <Link href={`/${order.restaurant_id}/${order.table.table_number}`} className="block">
                    <Button
                        className="w-full bg-brand-blue hover:bg-brand-blue/90"
                        size="lg"
                    >
                        {tTracker('backToMenu')}
                    </Button>
                </Link>
            </div>
        </div>
    )
}
