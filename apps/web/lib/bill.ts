export interface BillItem {
    unit_price: number
    quantity: number
}

export interface BillOrder {
    status: string
    payment_status: string
    order_items: BillItem[]
}

export interface BillSummary {
    subtotal: number
    tax: number
    discount: number
    total: number
}

const SERVED_STATUSES = ['READY', 'COMPLETED']

const roundToCents = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100

/** Cancelled orders stay on the bill for reference but are never charged. */
export function chargeableOrders<T extends { status: string }>(orders: T[]): T[] {
    return orders.filter((order) => order.status !== 'CANCELLED')
}

/** What these items cost, whatever has happened to their order. */
export function priceItems(items: BillItem[], taxRate: number, discount = 0): BillSummary {
    const subtotal = roundToCents(items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0))
    const tax = roundToCents(subtotal * taxRate)
    const appliedDiscount = roundToCents(Math.min(Math.max(discount, 0), subtotal))

    return {
        subtotal,
        tax,
        discount: appliedDiscount,
        total: roundToCents(subtotal + tax - appliedDiscount),
    }
}

/** Mirrors the amounts process_payment() calculates; the database has the final say. */
export function calculateBill(orders: BillOrder[], taxRate: number, discount = 0): BillSummary {
    const items = chargeableOrders(orders).flatMap((order) => order.order_items)
    return priceItems(items, taxRate, discount)
}

export function countUnservedOrders(orders: { status: string }[]): number {
    return chargeableOrders(orders).filter((order) => !SERVED_STATUSES.includes(order.status)).length
}

export function hasServedOrder(orders: { status: string }[]): boolean {
    return orders.some((order) => SERVED_STATUSES.includes(order.status))
}

export function isBillPaid(orders: { status: string; payment_status: string }[]): boolean {
    const chargeable = chargeableOrders(orders)
    return chargeable.length > 0 && chargeable.every((order) => order.payment_status === 'PAID')
}

/** Groups orders by bill, keeping the order in which each bill first appears. */
export function groupByBill<T extends { id: string; bill_id: string | null }>(
    orders: T[]
): { billId: string; orders: T[] }[] {
    const groups = new Map<string, T[]>()
    for (const order of orders) {
        const key = order.bill_id ?? order.id
        const group = groups.get(key)
        if (group) group.push(order)
        else groups.set(key, [order])
    }
    return Array.from(groups, ([billId, billOrders]) => ({ billId, orders: billOrders }))
}
