'use client'

import { useEffect, useState } from 'react'
import { ArrowLeft, ShoppingCart } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { useFormat } from '@/lib/useFormat'
import type { CartItem } from './types'

interface Props {
    cart: CartItem[]
    total: number
    submitting: boolean
    errorMessage: string | null
    /** Dishes that sold out, including after they were added */
    soldOutIds: Set<string>
    onPlaceOrder: () => void
    /** Set for take-away only, where the guest may leave a name */
    customerName?: string
    onCustomerName?: (name: string) => void
}

/**
 * The order footer: count, total and Place Order. "Back to menu" shrinks it to one line so the
 * dishes can be browsed; tapping that line opens it again.
 */
export default function CartBar({ cart, total, submitting, errorMessage, soldOutIds, onPlaceOrder, customerName, onCustomerName }: Props) {
    const t = useTranslations('menu')
    const format = useFormat()
    const [minimized, setMinimized] = useState(false)
    const count = cart.reduce((sum, item) => sum + item.quantity, 0)
    const blocked = cart.some((line) => soldOutIds.has(line.menuItem.id))
    const items = t('items', { count: format.number(count) })

    // A new order starts with the full footer
    useEffect(() => {
        if (count === 0) setMinimized(false)
    }, [count])

    if (count === 0) return null

    if (minimized) {
        return (
            <div className="sticky bottom-0 z-20 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
                <button
                    id="cart-bar"
                    type="button"
                    onClick={() => setMinimized(false)}
                    className="mx-auto flex min-h-[52px] w-full max-w-4xl flex-wrap items-center justify-between gap-x-3 rounded-xl bg-brand-orange px-4 py-2 text-sm font-semibold text-white shadow-lg"
                >
                    <span>
                        {items} · {format.money(total)}
                    </span>
                    <span className="flex items-center gap-2">
                        <ShoppingCart aria-hidden="true" className="h-5 w-5 shrink-0" />
                        {t('viewOrder')}
                    </span>
                </button>
            </div>
        )
    }

    return (
        // Scrolls inside itself if a short screen or an open keyboard leaves too little room
        <div id="cart-footer" className="sticky bottom-0 z-20 max-h-[70dvh] overflow-y-auto border-t-2 border-brand-blue bg-white shadow-lg">
            <div className="mx-auto max-w-4xl space-y-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
                <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-blue/10 text-brand-blue">
                            <ShoppingCart aria-hidden="true" className="h-4 w-4" />
                        </div>
                        <span className="font-medium">{items}</span>
                    </div>
                    <span className="text-lg font-bold text-brand-blue">{format.money(total)}</span>
                </div>
                {customerName !== undefined && (
                    <Input
                        maxLength={60}
                        value={customerName}
                        onChange={(e) => onCustomerName?.(e.target.value)}
                        placeholder={t('namePlaceholder')}
                        aria-label={t('namePlaceholder')}
                    />
                )}
                {blocked && (
                    <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
                        {t('soldOutInCart')}
                    </p>
                )}
                {errorMessage && !blocked && (
                    <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-600">
                        {errorMessage}
                    </p>
                )}
                <Button size="lg" className="w-full bg-brand-orange hover:bg-brand-orange/90" onClick={onPlaceOrder} disabled={submitting || blocked}>
                    {submitting && <Spinner className="mr-2" />}
                    {submitting ? t('placing') : t('placeOrder')}
                </Button>
                <Button variant="outline" className="w-full border-brand-blue text-brand-blue hover:bg-brand-blue/5 hover:text-brand-blue" onClick={() => setMinimized(true)}>
                    <ArrowLeft aria-hidden="true" className="mr-2 h-4 w-4" />
                    {t('backToMenu')}
                </Button>
            </div>
        </div>
    )
}
