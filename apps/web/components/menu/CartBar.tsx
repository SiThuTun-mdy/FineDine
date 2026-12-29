'use client'

import { useEffect, useState } from 'react'
import { ArrowLeft, ShoppingCart } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { localizedText } from '@restaurant-qr/shared'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { useFormat } from '@/lib/useFormat'
import QuantityStepper from './QuantityStepper'
import type { CartItem } from './types'

interface Props {
    cart: CartItem[]
    /** Dishes that sold out, including after they were added */
    soldOutIds: Set<string>
    total: number
    submitting: boolean
    errorMessage: string | null
    onQuantity: (itemId: string, delta: number) => void
    onRemark: (itemId: string, remark: string) => void
    onPlaceOrder: () => void
    /** Set for take-away only, where the guest may leave a name */
    customerName?: string
    onCustomerName?: (name: string) => void
}

/** One line at the bottom of the menu; tapping it opens the order. */
export default function CartBar({ cart, soldOutIds, total, submitting, errorMessage, onQuantity, onRemark, onPlaceOrder, customerName, onCustomerName }: Props) {
    const t = useTranslations('menu')
    const format = useFormat()
    const [open, setOpen] = useState(false)
    const count = cart.reduce((sum, item) => sum + item.quantity, 0)
    const blocked = cart.some((line) => soldOutIds.has(line.menuItem.id))

    // The phone's Back button closes the order instead of leaving the menu
    useEffect(() => {
        if (!open) return
        const close = () => setOpen(false)
        window.addEventListener('popstate', close)
        return () => window.removeEventListener('popstate', close)
    }, [open])

    const show = () => {
        window.history.pushState(null, '', window.location.href)
        setOpen(true)
    }
    const hide = () => window.history.back()

    // Removing the last dish leaves nothing to show. Only the guest's own removal closes the sheet:
    // the cart is also emptied once an order is placed, while the next page is loading.
    const change = (itemId: string, delta: number) => {
        onQuantity(itemId, delta)
        if (count + delta <= 0) hide()
    }

    if (count === 0 && !open) return null

    return (
        <>
            <div className="sticky bottom-0 z-20 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
                <button
                    id="cart-bar"
                    type="button"
                    onClick={show}
                    className="mx-auto flex min-h-[52px] w-full max-w-4xl flex-wrap items-center justify-between gap-x-3 rounded-xl bg-brand-orange px-4 py-2 text-sm font-semibold text-white shadow-lg"
                >
                    <span>
                        {t('items', { count: format.number(count) })} · {format.money(total)}
                    </span>
                    <span className="flex items-center gap-2">
                        <ShoppingCart aria-hidden="true" className="h-5 w-5 shrink-0" />
                        {t('viewOrder')}
                    </span>
                </button>
            </div>

            <Dialog open={open} onOpenChange={(next) => !next && hide()}>
                <DialogContent closeLabel={t('close')} className="[@media(max-height:640px)]:max-h-[95dvh]">
                    <DialogTitle className="pr-10 text-brand-blue">{t('yourOrder')}</DialogTitle>
                    <DialogDescription className="sr-only">{t('items', { count: format.number(count) })}</DialogDescription>

                    {/* Only the dishes scroll, but always with room for one dish and its remark. With the keyboard
                        open on a short screen the whole sheet scrolls instead. */}
                    <ul className="min-h-28 flex-1 divide-y overflow-y-auto">
                        {cart.map((line) => {
                            const name = localizedText(line.menuItem, format.locale).name
                            const soldOut = soldOutIds.has(line.menuItem.id)
                            return (
                                <li key={line.menuItem.id} className="space-y-2 py-2">
                                    <div className="flex items-center gap-2">
                                        <div className="min-w-0 flex-1">
                                            <p className="break-words text-sm">{name}</p>
                                            <p className="text-sm font-bold">{format.money(line.menuItem.price * line.quantity)}</p>
                                            {soldOut && <p className="text-sm font-semibold text-red-700">{t('soldOut')}</p>}
                                        </div>
                                        {soldOut ? (
                                            <Button variant="outline" aria-label={t('removeItem', { name })} onClick={() => change(line.menuItem.id, -line.quantity)}>
                                                {t('remove')}
                                            </Button>
                                        ) : (
                                            <QuantityStepper name={name} quantity={line.quantity} onChange={(d) => change(line.menuItem.id, d)} />
                                        )}
                                    </div>
                                    {!soldOut && (
                                        <Input
                                            placeholder={t('instructionsPlaceholder')}
                                            value={line.special_instructions}
                                            onChange={(e) => onRemark(line.menuItem.id, e.target.value)}
                                            aria-label={t('instructionsLabel', { name })}
                                        />
                                    )}
                                </li>
                            )
                        })}
                    </ul>

                    <div className="flex justify-between gap-3 font-bold text-brand-blue">
                        <span>{t('total')}</span>
                        <span>{format.money(total)}</span>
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
                    <Button variant="outline" className="w-full border-brand-blue text-brand-blue hover:bg-brand-blue/5 hover:text-brand-blue" onClick={hide}>
                        <ArrowLeft aria-hidden="true" className="mr-2 h-4 w-4" />
                        {t('backToMenu')}
                    </Button>
                </DialogContent>
            </Dialog>
        </>
    )
}
