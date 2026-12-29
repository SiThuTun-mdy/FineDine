'use client'

import { ArrowRight, CheckCircle2, Clock, MapPin } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { localizedText } from '@restaurant-qr/shared'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { priceItems } from '@/lib/bill'
import { estimatePrepTime } from '@/lib/prepTime'
import { useFormat } from '@/lib/useFormat'
import type { StatusCardItem } from './OrderStatusCard'

interface Props {
    orderId: string
    status: string
    restaurantName: string
    /** Where the order goes: the table's name, or the take-away number */
    place: string
    taxRate: number
    items: StatusCardItem[]
    onTrack: () => void
    /** What this kind of order needs the guest to know, above the order number */
    children?: React.ReactNode
}

/** The screen right after ordering. Dine-in and take-away share it. */
export default function OrderConfirmation({ orderId, status, restaurantName, place, taxRate, items, onTrack, children }: Props) {
    const format = useFormat()
    const t = useTranslations('receipt')
    const tStatus = useTranslations('orderStatus')
    const tTracker = useTranslations('tracker')
    const prepTime = estimatePrepTime(items.reduce((sum, item) => sum + item.quantity, 0))
    const { subtotal, tax, total } = priceItems(items, taxRate)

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
                    <h1 className="text-2xl font-bold text-brand-blue">{t('confirmedTitle')}</h1>
                    <p className="text-gray-500 mt-1">{tTracker('orderPlacedBody')}</p>
                </div>

                {children}

                {/* Order Number */}
                <Card className="border-brand-blue/20">
                    <CardContent className="py-4">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-xs text-gray-500 uppercase tracking-wide">{t('orderNumber')}</p>
                                <p className="text-lg font-bold text-brand-blue mt-0.5">#{orderId.slice(0, 8).toUpperCase()}</p>
                            </div>
                            <Badge className="bg-brand-blue/10 text-brand-blue border-brand-blue/20">{tStatus(status)}</Badge>
                        </div>
                    </CardContent>
                </Card>

                {/* Estimated Prep Time */}
                <Card className="border-brand-orange/30 bg-brand-orange/5">
                    <CardContent className="py-4">
                        <div className="flex items-center gap-3">
                            <div className="flex items-center justify-center h-10 w-10 rounded-full bg-brand-orange/10 text-brand-orange shrink-0">
                                <Clock className="h-5 w-5" />
                            </div>
                            <div>
                                <p className="text-sm font-medium text-gray-700">{t('prepTime')}</p>
                                <p className="text-lg font-bold text-brand-orange">
                                    {t('minutes', { min: format.number(prepTime.min), max: format.number(prepTime.max) })}
                                </p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Place */}
                <Card>
                    <CardContent className="py-4">
                        <div className="flex items-center gap-3">
                            <div className="flex items-center justify-center h-10 w-10 rounded-full bg-brand-blue/10 text-brand-blue shrink-0">
                                <MapPin className="h-5 w-5" />
                            </div>
                            <div>
                                <p className="text-sm text-gray-500">{restaurantName}</p>
                                <p className="font-medium">{place}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Order Summary */}
                <Card>
                    <CardContent className="py-4">
                        <h3 className="font-semibold text-brand-blue mb-3">{t('orderSummary')}</h3>
                        <div className="space-y-2">
                            {items.map((item) => (
                                <div key={item.id} className="flex justify-between gap-3 text-sm">
                                    <span className="min-w-0 break-words text-gray-700">
                                        {format.number(item.quantity)}× {localizedText(item.menu_item, format.locale).name}
                                    </span>
                                    <span className="shrink-0 font-medium">{format.money(item.unit_price * item.quantity)}</span>
                                </div>
                            ))}
                        </div>
                        <div className="border-t border-gray-100 mt-3 pt-3 space-y-2">
                            <div className="flex justify-between text-sm">
                                <span className="text-gray-600">{t('subtotal')}</span>
                                <span>{format.money(subtotal)}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                                <span className="text-gray-600">{t('tax', { rate: format.number(taxRate * 100, 1) })}</span>
                                <span>{format.money(tax)}</span>
                            </div>
                            <div className="flex justify-between font-bold text-brand-blue pt-2 border-t border-gray-100">
                                <span>{t('total')}</span>
                                <span>{format.money(total)}</span>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Track Order Button */}
                <Button onClick={onTrack} className="w-full bg-brand-orange hover:bg-brand-orange/90" size="lg">
                    {t('track')}
                    <ArrowRight className="h-4 w-4 ml-2" />
                </Button>
            </div>
        </div>
    )
}
