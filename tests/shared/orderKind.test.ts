import { countsAsSale, isActiveOrder } from '../../apps/web/lib/orderKind'

const order = (order_type: string, status: string, payment_status: string) => ({ order_type, status, payment_status })

describe('order kinds on dashboards', () => {
    it('leaves unpaid take-away out of active orders and sales', () => {
        const unpaid = order('TAKEAWAY', 'PENDING', 'UNPAID')

        expect(isActiveOrder(unpaid)).toBe(false)
        expect(countsAsSale(unpaid)).toBe(false)
    })

    it('counts a paid take-away order before it is collected, unless cancelled', () => {
        expect(countsAsSale(order('TAKEAWAY', 'PREPARING', 'PAID'))).toBe(true)
        expect(countsAsSale(order('TAKEAWAY', 'CANCELLED', 'PAID'))).toBe(false)
        expect(countsAsSale(order('TAKEAWAY', 'CANCELLED', 'REFUNDED'))).toBe(false)
    })

    it('treats dine-in as before', () => {
        expect(isActiveOrder(order('DINE_IN', 'PENDING', 'UNPAID'))).toBe(true)
        expect(countsAsSale(order('DINE_IN', 'COMPLETED', 'PAID'))).toBe(true)
        expect(countsAsSale(order('DINE_IN', 'READY', 'UNPAID'))).toBe(false)
    })
})
