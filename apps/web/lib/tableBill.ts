interface BillOrder {
    status: string
    payment_status: string
    order_items: { quantity: number; unit_price: number }[]
}

/** Orders the table has to pay for. Cancelled orders are not charged. */
export function payableOrders<T extends BillOrder>(orders: T[]): T[] {
    return orders.filter((order) => order.status !== 'CANCELLED')
}

const roundCents = (amount: number) => Math.round(amount * 100) / 100

/**
 * Totals for all orders on a table's bill. The cashier takes a payment per order,
 * so tax is rounded per order, as process_payment() does.
 */
export function calculateTableBill(orders: BillOrder[], taxRate: number) {
    let subtotal = 0
    let tax = 0
    let paid = 0

    const payable = payableOrders(orders)
    for (const order of payable) {
        const orderSubtotal = order.order_items.reduce(
            (sum, item) => sum + item.unit_price * item.quantity,
            0
        )
        const orderTax = roundCents(orderSubtotal * taxRate)
        subtotal += orderSubtotal
        tax += orderTax
        if (order.payment_status === 'PAID') paid += orderSubtotal + orderTax
    }

    const total = roundCents(subtotal + tax)
    return {
        subtotal: roundCents(subtotal),
        tax: roundCents(tax),
        total,
        paid: roundCents(paid),
        due: roundCents(total - paid),
        allPaid: payable.length > 0 && payable.every((order) => order.payment_status === 'PAID'),
    }
}
