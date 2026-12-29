import CustomerMenu from '@/components/menu/CustomerMenu'

export default function TableMenuPage({ params }: { params: { restaurantId: string; tableNumber: string } }) {
    return <CustomerMenu restaurantId={params.restaurantId} tableNumber={params.tableNumber} />
}
