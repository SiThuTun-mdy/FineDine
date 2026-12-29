'use client'

import { CheckCircle2, Clock, Receipt } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import type { BillSummary } from '@/lib/bill'
import { useFormat } from '@/lib/useFormat'

export default function BillCard({ bill, taxRate, payment }: { bill: BillSummary; taxRate: number; payment: 'PAID' | 'UNPAID' | 'REFUNDED' }) {
    const format = useFormat()
    const t = useTranslations('tracker')
    const tReceipt = useTranslations('receipt')
    const tPayment = useTranslations('paymentStatus')
    const paid = payment === 'PAID'

    return (
        <Card className="animate-slide-up border-brand-blue/20">
            <CardContent className="py-4">
                <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                        <span className="text-gray-600">{tReceipt('subtotal')}</span>
                        <span>{format.money(bill.subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                        <span className="text-gray-600">{tReceipt('tax', { rate: format.number(taxRate * 100, 1) })}</span>
                        <span>{format.money(bill.tax)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-brand-blue pt-2 border-t border-gray-100">
                        <div className="flex items-center gap-2">
                            <Receipt className="h-4 w-4 text-gray-400" />
                            <span>{paid ? t('billPaid') : t('billTotal')}</span>
                        </div>
                        <span>{format.money(bill.total)}</span>
                    </div>
                </div>
                <div className="mt-3 flex justify-end">
                    <Badge variant={paid ? 'default' : 'outline'} className={paid ? 'bg-emerald-600 gap-1' : 'gap-1'}>
                        {paid ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                        {tPayment(payment)}
                    </Badge>
                </div>
            </CardContent>
        </Card>
    )
}
