'use client'

import { Minus, Plus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { useFormat } from '@/lib/useFormat'

interface Props {
    name: string
    quantity: number
    onChange: (delta: number) => void
}

export default function QuantityStepper({ name, quantity, onChange }: Props) {
    const t = useTranslations('menu')
    const format = useFormat()

    return (
        <div className="flex shrink-0 items-center gap-1">
            <Button variant="outline" size="icon" className="rounded-full" aria-label={t('decrease', { name })} onClick={() => onChange(-1)}>
                <Minus aria-hidden="true" className="h-4 w-4" />
            </Button>
            <span className="min-w-6 text-center font-medium">{format.number(quantity)}</span>
            <Button variant="outline" size="icon" className="rounded-full" aria-label={t('increase', { name })} onClick={() => onChange(1)}>
                <Plus aria-hidden="true" className="h-4 w-4" />
            </Button>
        </div>
    )
}
