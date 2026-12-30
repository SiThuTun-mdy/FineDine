import type { SupabaseClient } from '@supabase/supabase-js'
import { resetDatabase } from '../helpers/resetDatabase'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { createRoleClient, createServiceClient } from '../helpers/supabaseTestClient'

// The fixture's restaurant charges 10% tax and sells a 12.50 burger at table 1

describe('get_sales_report', () => {
    const serviceClient = createServiceClient()
    let fixture: SeedFixture
    let owner: SupabaseClient
    let soupId: string

    beforeEach(async () => {
        await resetDatabase(serviceClient)
        fixture = await seedTestData(serviceClient)
        const { email, password } = fixture.profiles.restaurant_owner
        owner = await createRoleClient(email, password)
        soupId = (
            await insert('menu_items', {
                restaurant_id: fixture.restaurantId,
                category_id: fixture.categoryId,
                name: 'Test Soup',
                price: 5,
            })
        ).id
    }, 60_000)

    async function insert(table: string, row: Record<string, unknown>) {
        const { data, error } = await serviceClient.from(table).insert(row).select().single()
        if (error) throw new Error(`${table}: ${error.message}`)
        return data as { id: string }
    }

    interface Line {
        menuItemId?: string
        quantity: number
        price?: number
    }

    async function order(lines: Line[], row: Record<string, unknown> = {}) {
        const { id } = await insert('orders', {
            restaurant_id: fixture.restaurantId,
            table_id: fixture.tableId,
            ...row,
        })
        for (const line of lines) {
            await insert('order_items', {
                order_id: id,
                menu_item_id: line.menuItemId ?? fixture.menuItemId,
                quantity: line.quantity,
                unit_price: line.price ?? (line.menuItemId === soupId ? 5 : 12.5),
            })
        }
        return id
    }

    const takeaway = (lines: Line[], row: Record<string, unknown> = {}) =>
        order(lines, { order_type: 'TAKEAWAY', table_id: null, pickup_number: 1, payment_status: 'PAID', ...row })

    async function bill(openedAt: string, paidAt: string) {
        return (
            await insert('bills', {
                restaurant_id: fixture.restaurantId,
                table_id: fixture.tableId,
                status: 'PAID',
                created_at: openedAt,
                closed_at: paidAt,
            })
        ).id
    }

    /** A payment as the payment functions write it: amounts include tax, less the discount. */
    function payment(orderId: string, items: number, row: Record<string, unknown> = {}) {
        const discount = (row.discount_amount as number) ?? 0
        const tax = Math.round(items * 10) / 100
        return insert('payments', {
            order_id: orderId,
            restaurant_id: fixture.restaurantId,
            amount: items + tax - discount,
            tax_amount: tax,
            discount_amount: discount,
            total_amount: items + tax - discount,
            payment_method: 'CASH',
            payment_status: 'COMPLETED',
            ...row,
        })
    }

    async function report(from: string, to = from, group = 'day', client = owner) {
        const { data, error } = await client.rpc('get_sales_report', {
            p_restaurant_id: fixture.restaurantId,
            p_from: from,
            p_to: to,
            p_group: group,
        })
        if (error) throw new Error(error.message)
        return data
    }

    const paid = { status: 'COMPLETED', payment_status: 'PAID' }

    it('counts one dine-in bill once, with every order on it and none that were cancelled', async () => {
        const billId = await bill('2026-03-05T05:00:00Z', '2026-03-05T05:40:00Z')
        const first = await order([{ quantity: 2 }], { ...paid, bill_id: billId, created_at: '2026-03-05T05:00:00Z' })
        await order([{ menuItemId: soupId, quantity: 3 }], { ...paid, bill_id: billId, created_at: '2026-03-05T05:10:00Z' })
        await order([{ quantity: 9 }], { status: 'CANCELLED', bill_id: billId, created_at: '2026-03-05T05:20:00Z' })
        await payment(first, 40, { bill_id: billId, discount_amount: 4, created_at: '2026-03-05T05:40:00Z' })

        const result = await report('2026-03-05')

        expect(result.summary).toEqual({
            grossSales: 40,
            discounts: 4,
            netSales: 36,
            tax: 4,
            received: 40,
            refunds: 0,
            receivedAfterRefunds: 40,
            paidBills: 1,
            averageBill: 36,
        })
        expect(result.items.map((i: any) => [i.name, i.quantity, i.amount])).toEqual([
            ['Test Burger', 2, 25],
            ['Test Soup', 3, 15],
        ])
        expect(result.categories).toEqual([expect.objectContaining({ name: 'Mains', quantity: 5, amount: 40 })])
        expect(result.tables).toEqual([
            { tableId: fixture.tableId, tableNumber: 1, paidBills: 1, netSales: 36, averageMinutes: 40 },
        ])
        expect(result.orderTypes).toEqual([{ orderType: 'DINE_IN', paidBills: 1, netSales: 36 }])
        expect(result.paymentMethods).toEqual([{ method: 'CASH', paidBills: 1, received: 40, refunds: 0 }])
    })

    it('splits take-away from dine-in and one payment method from another', async () => {
        const dineIn = await order([{ quantity: 1 }], paid)
        await payment(dineIn, 12.5, { created_at: '2026-03-05T05:00:00Z' })
        const away = await takeaway([{ quantity: 2 }])
        await payment(away, 25, { payment_method: 'CARD', created_at: '2026-03-05T06:00:00Z' })

        const result = await report('2026-03-05')

        expect(result.orderTypes).toEqual([
            { orderType: 'DINE_IN', paidBills: 1, netSales: 12.5 },
            { orderType: 'TAKEAWAY', paidBills: 1, netSales: 25 },
        ])
        expect(result.paymentMethods.map((m: any) => [m.method, m.received])).toEqual([
            ['CARD', 27.5],
            ['CASH', 13.75],
        ])
        // A take-away order has no table
        expect(result.tables).toHaveLength(1)
    })

    it('counts a refund on the day it was made and leaves the day of the sale alone', async () => {
        const away = await takeaway([{ quantity: 2 }], { status: 'CANCELLED', payment_status: 'REFUNDED' })
        await payment(away, 25, {
            payment_status: 'REFUNDED',
            created_at: '2026-03-05T05:00:00Z',
            updated_at: '2026-03-07T05:00:00Z',
        })

        const sale = await report('2026-03-05')
        expect(sale.summary).toMatchObject({ received: 27.5, refunds: 0, receivedAfterRefunds: 27.5, paidBills: 1 })
        expect(sale.items).toEqual([expect.objectContaining({ quantity: 2, amount: 25 })])

        const refund = await report('2026-03-07')
        expect(refund.summary).toMatchObject({ received: 0, refunds: 27.5, receivedAfterRefunds: -27.5, paidBills: 0 })
        expect(refund.items).toEqual([])
    })

    it('dates by the Yangon day, which starts at 17:30 UTC', async () => {
        for (const at of ['2026-03-04T17:29:00Z', '2026-03-04T17:30:00Z', '2026-03-05T17:29:00Z', '2026-03-05T17:30:00Z']) {
            const id = await order([{ quantity: 1 }], { ...paid, created_at: at })
            await payment(id, 12.5, { created_at: at })
        }

        const result = await report('2026-03-05')

        expect(result.summary.paidBills).toBe(2)
        // 00:00 and 23:59 in Yangon
        expect(result.hours).toEqual([
            { hour: 0, orders: 1 },
            { hour: 23, orders: 1 },
        ])
        // 5 March 2026 is a Thursday
        expect(result.weekdays).toEqual([{ weekday: 4, orders: 2 }])
    })

    it('groups the trend by day, week or month and keeps empty periods', async () => {
        for (const at of ['2026-03-02T05:00:00Z', '2026-03-11T05:00:00Z']) {
            const id = await order([{ quantity: 1 }], paid)
            await payment(id, 12.5, { created_at: at })
        }
        const sales = (r: any) => r.trend.map((t: any) => [t.period, t.netSales])

        expect(sales(await report('2026-03-02', '2026-03-04'))).toEqual([
            ['2026-03-02', 12.5],
            ['2026-03-03', 0],
            ['2026-03-04', 0],
        ])
        // A week is labelled by its Monday, or by the first day asked for
        expect(sales(await report('2026-03-01', '2026-03-12', 'week'))).toEqual([
            ['2026-03-01', 0],
            ['2026-03-02', 12.5],
            ['2026-03-09', 12.5],
        ])
        expect(sales(await report('2026-03-01', '2026-04-10', 'month'))).toEqual([
            ['2026-03-01', 25],
            ['2026-04-01', 0],
        ])
    })

    it('lists what needs attention and keeps unpaid take-away out of peak hours', async () => {
        const at = { created_at: '2026-03-05T05:00:00Z' }
        await order([{ quantity: 1 }], { ...at, status: 'CANCELLED' })
        await order([{ quantity: 2 }], { ...at, status: 'COMPLETED' })
        await takeaway([{ quantity: 3 }], { ...at, status: 'CANCELLED' })
        await takeaway([{ quantity: 4 }], { ...at, payment_status: 'UNPAID' })

        const result = await report('2026-03-05')

        expect(result.attention).toEqual({
            cancelled: { count: 1, value: 12.5 },
            servedUnpaid: { count: 1, value: 25 },
            cancelledPaid: { count: 1, value: 37.5 },
        })
        expect(result.hours).toEqual([{ hour: 11, orders: 1 }])
    })

    it('adds up more than the 1,000 rows one request can return', async () => {
        const rows = Array.from({ length: 1100 }, () => ({
            id: crypto.randomUUID(),
            restaurant_id: fixture.restaurantId,
            table_id: fixture.tableId,
            status: 'COMPLETED',
            payment_status: 'PAID',
        }))
        const orders = await serviceClient.from('orders').insert(rows)
        expect(orders.error).toBeNull()
        const payments = await serviceClient.from('payments').insert(
            rows.map((row) => ({
                order_id: row.id,
                restaurant_id: fixture.restaurantId,
                amount: 1,
                total_amount: 1,
                payment_method: 'CASH',
                payment_status: 'COMPLETED',
                created_at: '2026-03-05T05:00:00Z',
            }))
        )
        expect(payments.error).toBeNull()

        expect((await report('2026-03-05')).summary).toMatchObject({ paidBills: 1100, received: 1100 })
    })

    it('agrees with the real payment and refund functions', async () => {
        const { data: orderId, error } = await serviceClient.rpc('create_order_with_session', {
            p_restaurant_id: fixture.restaurantId,
            p_table_id: fixture.tableId,
            p_items: [{ menu_item_id: fixture.menuItemId, quantity: 2, special_instructions: 'No onions' }],
        })
        expect(error).toBeNull()
        for (const status of ['ACCEPTED', 'PREPARING', 'READY']) {
            await serviceClient.rpc('update_order_status', { p_order_id: orderId, p_new_status: status })
        }
        const paidNow = await owner.rpc('process_payment', {
            p_order_id: orderId,
            p_amount: 27.5,
            p_tax_amount: 2.5,
        })
        expect(paidNow.error).toBeNull()

        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Yangon' }).format(new Date())
        expect((await report(today)).summary).toMatchObject({ grossSales: 25, received: 27.5, paidBills: 1 })

        const refunded = await owner.rpc('refund_payment', { p_payment_id: paidNow.data, p_reason: 'Cold' })
        expect(refunded.error).toBeNull()
        expect((await report(today)).summary).toMatchObject({ received: 27.5, refunds: 27.5, receivedAfterRefunds: 0 })
    })

    it('rejects a period it cannot report', async () => {
        await expect(report('2026-03-05', '2026-03-04')).rejects.toThrow('Invalid report period')
        await expect(report('2025-01-01', '2026-01-02')).rejects.toThrow('Invalid report period')
        await expect(report('2026-03-05', '2026-03-05', 'year')).rejects.toThrow('Invalid report period')
    })
})
