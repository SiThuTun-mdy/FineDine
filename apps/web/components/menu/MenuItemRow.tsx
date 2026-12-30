'use client'

import Image from 'next/image'
import { Minus, Plus, UtensilsCrossed } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { localizedText } from '@restaurant-qr/shared'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useFormat } from '@/lib/useFormat'
import type { CartItem, MenuItem } from './types'

interface Props {
    item: MenuItem
    cartItem?: CartItem
    onAdd: () => void
    onQuantity: (delta: number) => void
    onRemark: (remark: string) => void
}

// The buttons look small; the invisible ::after keeps them easy to tap
const STEP = 'relative h-7 w-7 min-h-0 min-w-0 rounded-full p-0 after:absolute after:-inset-y-2 after:-inset-x-[3px]'
const PILL = 'relative h-7 min-h-0 min-w-0 rounded-full px-3 py-0 text-xs after:absolute after:-inset-y-2 after:inset-x-0'

/** One dish as a card: picture on the left, name, price and controls beside it. */
export default function MenuItemRow({ item, cartItem, onAdd, onQuantity, onRemark }: Props) {
    const t = useTranslations('menu')
    const format = useFormat()
    const text = localizedText(item, format.locale)
    const soldOut = item.is_sold_out

    return (
        <li>
            <Card className="h-full overflow-hidden transition-shadow hover:shadow-md">
                <CardContent className="p-3">
                    <div className="flex gap-3">
                        {item.image_url ? (
                            <Image
                                src={item.image_url}
                                alt={text.name}
                                width={64}
                                height={64}
                                className={`h-16 w-16 shrink-0 rounded-lg object-cover ${soldOut ? 'opacity-50 grayscale' : ''}`}
                            />
                        ) : (
                            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-brand-blue/5 text-brand-blue/30">
                                <UtensilsCrossed aria-hidden="true" className="h-6 w-6" />
                            </div>
                        )}
                        <div className="min-w-0 flex-1">
                            <h3 className="break-words text-sm font-medium">{text.name}</h3>
                            <p className="line-clamp-1 text-xs text-gray-500">{text.description}</p>
                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                                <span className={`text-sm font-bold ${soldOut ? 'text-gray-500' : 'text-brand-blue'}`}>
                                    {format.money(item.price)}
                                </span>
                                {/* A sold-out dish has no Add button. One already in the order can only be taken out. */}
                                {soldOut ? (
                                    <span className="flex flex-wrap items-center justify-end gap-2">
                                        <span className="rounded-full bg-red-100 px-2 text-xs font-semibold leading-6 text-red-700">
                                            {t('soldOut')}
                                        </span>
                                        {cartItem && (
                                            <Button variant="outline" className={PILL} aria-label={t('removeItem', { name: text.name })} onClick={() => onQuantity(-cartItem.quantity)}>
                                                {t('remove')}
                                            </Button>
                                        )}
                                    </span>
                                ) : cartItem ? (
                                    <div className="flex items-center gap-1.5">
                                        <Button variant="outline" className={STEP} aria-label={t('decrease', { name: text.name })} onClick={() => onQuantity(-1)}>
                                            <Minus aria-hidden="true" className="h-3.5 w-3.5" />
                                        </Button>
                                        <span className="min-w-5 text-center text-sm font-medium">{format.number(cartItem.quantity)}</span>
                                        <Button variant="outline" className={STEP} aria-label={t('increase', { name: text.name })} onClick={() => onQuantity(1)}>
                                            <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                                        </Button>
                                    </div>
                                ) : (
                                    <Button className={`${PILL} bg-brand-orange hover:bg-brand-orange/90`} onClick={onAdd}>
                                        <Plus aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                                        {t('add')}
                                    </Button>
                                )}
                            </div>
                            {cartItem && !soldOut && (
                                <input
                                    type="text"
                                    placeholder={t('instructionsPlaceholder')}
                                    value={cartItem.special_instructions}
                                    onChange={(e) => onRemark(e.target.value)}
                                    className="mt-2 min-h-[36px] w-full rounded border px-2 py-1.5 text-xs"
                                    aria-label={t('instructionsLabel', { name: text.name })}
                                />
                            )}
                        </div>
                    </div>
                </CardContent>
            </Card>
        </li>
    )
}
