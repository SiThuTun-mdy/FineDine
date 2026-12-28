import { resetDatabase } from '../helpers/resetDatabase'
import { seedTestData, type SeedFixture } from '../helpers/seedTestData'
import { createServiceClient } from '../helpers/supabaseTestClient'

describe('multiple orders on one bill', () => {
    const serviceClient = createServiceClient()
    let fixture: SeedFixture

    beforeEach(async () => {
        await resetDatabase(serviceClient)
        fixture = await seedTestData(serviceClient)
    })

    async function placeOrder(quantity = 1): Promise<string> {
        const { data, error } = await serviceClient.rpc('create_order_with_session', {
            p_restaurant_id: fixture.restaurantId,
            p_table_id: fixture.tableId,
            p_items: [{ menu_item_id: fixture.menuItemId, quantity }],
        })
        expect(error).toBeNull()
        return data as string
    }

    async function moveToReady(orderId: string) {
        for (const status of ['ACCEPTED', 'PREPARING', 'READY']) {
            const { error } = await serviceClient.rpc('update_order_status', {
                p_order_id: orderId,
                p_new_status: status,
            })
            expect(error).toBeNull()
        }
    }

    const pay = (orderId: string, amount: number, tax: number) =>
        serviceClient.rpc('process_payment', {
            p_order_id: orderId,
            p_amount: amount,
            p_tax_amount: tax,
            p_payment_method: 'CASH',
        })

    async function getOrder(orderId: string) {
        const { data } = await serviceClient
            .from('orders')
            .select('status, payment_status, bill_id, table_session_id')
            .eq('id', orderId)
            .single()
        return data!
    }

    async function getBillStatus(billId: string) {
        const { data } = await serviceClient.from('bills').select('status').eq('id', billId).single()
        return data!.status
    }

    it("adds later orders to the first order's bill, each with its own session and status", async () => {
        const firstId = await placeOrder()
        const secondId = await placeOrder()
        await moveToReady(firstId)

        const first = await getOrder(firstId)
        const second = await getOrder(secondId)

        expect(second.bill_id).toBe(first.bill_id)
        expect(second.table_session_id).not.toBe(first.table_session_id)
        expect(first.status).toBe('READY')
        expect(second.status).toBe('PENDING')
    })

    it('puts simultaneous orders on one bill', async () => {
        const ids = await Promise.all(Array.from({ length: 5 }, () => placeOrder()))
        const orders = await Promise.all(ids.map(getOrder))

        expect(new Set(orders.map((o) => o.bill_id)).size).toBe(1)
        expect(new Set(orders.map((o) => o.table_session_id)).size).toBe(5)
    })

    it('pays every order together, closes the bill, and opens a new bill for the next order', async () => {
        const firstId = await placeOrder()
        const secondId = await placeOrder(2)
        await moveToReady(firstId)
        await moveToReady(secondId)

        const { data: paymentId, error } = await pay(firstId, 41.25, 3.75)
        expect(error).toBeNull()

        const first = await getOrder(firstId)
        const second = await getOrder(secondId)
        expect(first).toMatchObject({ status: 'COMPLETED', payment_status: 'PAID' })
        expect(second).toMatchObject({ status: 'COMPLETED', payment_status: 'PAID' })
        expect(await getBillStatus(first.bill_id)).toBe('PAID')

        const { data: sessions } = await serviceClient.from('order_sessions').select('status')
        expect(sessions!.map((s) => s.status)).toEqual(['CLOSED', 'CLOSED'])

        const { data: payment } = await serviceClient
            .from('payments')
            .select('bill_id, total_amount')
            .eq('id', paymentId)
            .single()
        expect(payment!.bill_id).toBe(first.bill_id)
        expect(Number(payment!.total_amount)).toBe(41.25)

        const next = await getOrder(await placeOrder())
        expect(next.bill_id).not.toBe(first.bill_id)
    })

    it('rejects payment while an order is not ready, and payment for only part of the bill', async () => {
        const firstId = await placeOrder()
        const secondId = await placeOrder()
        await moveToReady(firstId)

        const early = await pay(firstId, 27.5, 2.5)
        expect(early.error!.message).toMatch(/not ready/)

        await moveToReady(secondId)
        const partial = await pay(firstId, 13.75, 1.25)
        expect(partial.error!.message).toMatch(/mismatch|does not match/)
    })

    it('does not charge or complete a cancelled order', async () => {
        const firstId = await placeOrder()
        const secondId = await placeOrder()
        await moveToReady(firstId)
        await serviceClient.rpc('update_order_status', { p_order_id: secondId, p_new_status: 'CANCELLED' })

        const { error } = await pay(firstId, 13.75, 1.25)
        expect(error).toBeNull()
        expect(await getOrder(secondId)).toMatchObject({ status: 'CANCELLED', payment_status: 'UNPAID' })
    })

    it('release_table cancels every open order and voids the bill', async () => {
        const firstId = await placeOrder()
        const secondId = await placeOrder()

        const { error } = await serviceClient.rpc('release_table', { p_table_id: fixture.tableId })
        expect(error).toBeNull()

        const first = await getOrder(firstId)
        expect(first.status).toBe('CANCELLED')
        expect((await getOrder(secondId)).status).toBe('CANCELLED')
        expect(await getBillStatus(first.bill_id)).toBe('VOID')
    })

    it('refund_payment marks every paid order on the bill REFUNDED', async () => {
        const firstId = await placeOrder()
        const secondId = await placeOrder()
        await moveToReady(firstId)
        await moveToReady(secondId)
        const { data: paymentId } = await pay(firstId, 27.5, 2.5)

        await serviceClient.rpc('refund_payment', { p_payment_id: paymentId, p_reason: 'test' })

        expect((await getOrder(firstId)).payment_status).toBe('REFUNDED')
        expect((await getOrder(secondId)).payment_status).toBe('REFUNDED')
    })
})
