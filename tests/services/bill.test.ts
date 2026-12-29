import {
    calculateBill,
    priceItems,
    chargeableOrders,
    countUnservedOrders,
    groupByBill,
    hasServedOrder,
    isBillPaid,
} from '../../apps/web/lib/bill'

const order = (status: string, prices: number[], payment_status = 'UNPAID') => ({
    status,
    payment_status,
    order_items: prices.map((unit_price) => ({ unit_price, quantity: 1 })),
})

describe('bill', () => {
    it('totals every order on the bill and skips cancelled ones', () => {
        const orders = [order('READY', [12.5]), order('COMPLETED', [10, 2.5]), order('CANCELLED', [99])]

        expect(calculateBill(orders, 0.1)).toEqual({ subtotal: 25, tax: 2.5, discount: 0, total: 27.5 })
        expect(chargeableOrders(orders)).toHaveLength(2)
    })

    it('rounds tax to cents and caps the discount at the subtotal, as process_payment() does', () => {
        expect(calculateBill([order('READY', [10.1])], 0.0825)).toMatchObject({ tax: 0.83, total: 10.93 })
        expect(calculateBill([order('READY', [10])], 0.1, 50)).toMatchObject({ discount: 10, total: 1 })
        expect(calculateBill([order('READY', [10])], 0.1, -5)).toMatchObject({ discount: 0, total: 11 })
    })

    it('counts orders that still block payment', () => {
        const orders = [order('READY', []), order('PREPARING', []), order('PENDING', []), order('CANCELLED', [])]

        expect(countUnservedOrders(orders)).toBe(2)
        expect(hasServedOrder(orders)).toBe(true)
        expect(hasServedOrder([order('PENDING', [])])).toBe(false)
    })

    it('treats a bill as paid when every order that was not cancelled is paid', () => {
        expect(isBillPaid([order('COMPLETED', [], 'PAID'), order('CANCELLED', [])])).toBe(true)
        expect(isBillPaid([order('COMPLETED', [], 'PAID'), order('READY', [])])).toBe(false)
        expect(isBillPaid([order('CANCELLED', [])])).toBe(false)
        expect(isBillPaid([])).toBe(false)
    })

    it('groups orders by bill and keeps orders without a bill separate', () => {
        const groups = groupByBill([
            { id: '1', bill_id: 'a' },
            { id: '2', bill_id: 'b' },
            { id: '3', bill_id: 'a' },
            { id: '4', bill_id: null },
        ])

        expect(groups.map((g) => [g.billId, g.orders.map((o) => o.id)])).toEqual([
            ['a', ['1', '3']],
            ['b', ['2']],
            ['4', ['4']],
        ])
    })
})

describe('priceItems', () => {
    it('prices items even when their order was cancelled, so a refund shows its amount', () => {
        const items = [{ unit_price: 6.5, quantity: 1 }]

        expect(calculateBill([{ status: 'CANCELLED', payment_status: 'PAID', order_items: items }], 0.0825).total).toBe(0)
        expect(priceItems(items, 0.0825)).toMatchObject({ subtotal: 6.5, tax: 0.54, total: 7.04 })
    })
})
