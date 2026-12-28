export interface KindOfOrder {
    order_type: string
    status: string
    payment_status: string
}

const unpaidTakeaway = (order: KindOfOrder) => order.order_type === 'TAKEAWAY' && order.payment_status === 'UNPAID'

/** Being worked on. A take-away order nobody has paid for is not. */
export const isActiveOrder = (order: KindOfOrder) =>
    order.status !== 'COMPLETED' && order.status !== 'CANCELLED' && !unpaidTakeaway(order)

/** Counts towards sales: served at a table, or a take-away order paid and not cancelled. */
export function countsAsSale(order: KindOfOrder) {
    if (order.order_type !== 'TAKEAWAY') return order.status === 'COMPLETED'
    return order.payment_status === 'PAID' && order.status !== 'CANCELLED'
}
