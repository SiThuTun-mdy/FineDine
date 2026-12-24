import { calculateTableBill } from '@/lib/tableBill'

const order = (unit_price: number, payment_status = 'UNPAID', status = 'READY') => ({
    status,
    payment_status,
    order_items: [{ quantity: 1, unit_price }],
})

describe('calculateTableBill', () => {
    it('charges for every order when nothing is paid', () => {
        expect(calculateTableBill([order(12.5), order(25)], 0.1)).toEqual({
            subtotal: 37.5,
            tax: 3.75,
            total: 41.25,
            paid: 0,
            due: 41.25,
            allPaid: false,
        })
    })

    it('takes paid orders off the amount due', () => {
        const bill = calculateTableBill([order(12.5, 'PAID', 'COMPLETED'), order(25)], 0.1)
        expect(bill).toMatchObject({ total: 41.25, paid: 13.75, due: 27.5, allPaid: false })
    })

    it('owes nothing once every order is paid', () => {
        const bill = calculateTableBill([order(12.5, 'PAID'), order(25, 'PAID')], 0.1)
        expect(bill).toMatchObject({ paid: 41.25, due: 0, allPaid: true })
    })

    it('does not charge or wait for a cancelled order', () => {
        const bill = calculateTableBill([order(12.5, 'PAID'), order(25, 'UNPAID', 'CANCELLED')], 0.1)
        expect(bill).toMatchObject({ total: 13.75, due: 0, allPaid: true })
    })

    it('is not paid when every order is cancelled', () => {
        const bill = calculateTableBill([order(12.5, 'UNPAID', 'CANCELLED')], 0.1)
        expect(bill).toMatchObject({ total: 0, due: 0, allPaid: false })
    })

    it('rounds tax per order, matching what the cashier charges', () => {
        // 1.05 * 10% = 0.105, charged as 0.11 on each order
        expect(calculateTableBill([order(1.05), order(1.05)], 0.1)).toMatchObject({ tax: 0.22, total: 2.32 })
    })
})
