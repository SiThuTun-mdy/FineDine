'use client'

import Image from 'next/image'
import { Plus, UtensilsCrossed } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { localizedText } from '@restaurant-qr/shared'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useFormat } from '@/lib/useFormat'
import QuantityStepper from './QuantityStepper'
import type { CartItem, MenuItem } from './types'

interface Props {
    item: MenuItem
    cartItem?: CartItem
    onAdd: () => void
    onQuantity: (delta: number) => void
    onRemark: (remark: string) => void
}

export default function MenuItemRow({ item, cartItem, onAdd, onQuantity, onRemark }: Props) {
    const t = useTranslations('menu')
    const format = useFormat()
    const text = localizedText(item, format.locale)

    return (
        <li className="py-3">
            <div className="flex gap-3">
                <div className="min-w-0 flex-1">
                    <h3 className="break-words font-medium">{text.name}</h3>
                    {item.is_sold_out && (
                        <p className="mt-0.5 inline-block rounded-full bg-red-100 px-2 text-xs font-semibold leading-6 text-red-700">
                            {t('soldOut')}
                        </p>
                    )}
                    {text.description && <p className="mt-0.5 line-clamp-2 text-sm text-gray-500">{text.description}</p>}
                    <p className={`mt-1 font-bold ${item.is_sold_out ? 'text-gray-500' : 'text-brand-blue'}`}>{format.money(item.price)}</p>
                </div>
                {item.image_url ? (
                    <Image src={item.image_url} alt="" width={88} height={88} className={`h-[88px] w-[88px] shrink-0 rounded-lg object-cover ${item.is_sold_out ? 'opacity-50 grayscale' : ''}`} />
                ) : (
                    <div className="flex h-[88px] w-[88px] shrink-0 items-center justify-center rounded-lg bg-brand-blue/5 text-brand-blue/30">
                        <UtensilsCrossed aria-hidden="true" className="h-7 w-7" />
                    </div>
                )}
            </div>
            {/* A sold-out dish has no Add button. One already in the order can only be taken out. */}
            {item.is_sold_out ? (
                cartItem && (
                    <div className="mt-2 flex justify-end">
                        <Button variant="outline" aria-label={t('removeItem', { name: text.name })} onClick={() => onQuantity(-cartItem.quantity)}>
                            {t('remove')}
                        </Button>
                    </div>
                )
            ) : (
                <>
                    <div className="mt-2 flex justify-end">
                        {cartItem ? (
                            <QuantityStepper name={text.name} quantity={cartItem.quantity} onChange={onQuantity} />
                        ) : (
                            <Button className="rounded-full bg-brand-orange px-5 hover:bg-brand-orange/90" onClick={onAdd}>
                                <Plus aria-hidden="true" className="mr-1 h-4 w-4" />
                                {t('add')}
                            </Button>
                        )}
                    </div>
                    {cartItem && (
                        <Input
                            className="mt-2"
                            placeholder={t('instructionsPlaceholder')}
                            value={cartItem.special_instructions}
                            onChange={(e) => onRemark(e.target.value)}
                            aria-label={t('instructionsLabel', { name: text.name })}
                        />
                    )}
                </>
            )}
        </li>
    )
}
