'use client'

import Link from 'next/link'
import { ShoppingBag, UtensilsCrossed } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import LanguageSwitcher from '@/components/LanguageSwitcher'

interface Props {
  restaurantId: string
  restaurantName: string
  onDineIn: () => void
}

export default function OrderTypeChoice({ restaurantId, restaurantName, onDineIn }: Props) {
  const t = useTranslations('takeaway')

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="flex justify-end">
        <LanguageSwitcher />
      </div>
      <div className="max-w-sm mx-auto pt-16 space-y-4 text-center">
        <h1 className="text-2xl font-bold text-brand-blue">{restaurantName}</h1>
        <p className="text-gray-600">{t('how')}</p>
        <Button size="lg" className="w-full h-20 text-lg bg-brand-orange hover:bg-brand-orange/90" onClick={onDineIn}>
          <UtensilsCrossed className="h-6 w-6 mr-2" />
          {t('dineIn')}
        </Button>
        <Link
          href={`/${restaurantId}/takeaway`}
          className="flex w-full h-20 items-center justify-center gap-2 rounded-md border-2 border-brand-blue bg-white text-lg font-medium text-brand-blue"
        >
          <ShoppingBag className="h-6 w-6" />
          {t('takeAway')}
        </Link>
      </div>
    </div>
  )
}
