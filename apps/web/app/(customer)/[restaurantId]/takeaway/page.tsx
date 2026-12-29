import CustomerMenu from '@/components/menu/CustomerMenu'

export default function TakeawayMenuPage({ params }: { params: { restaurantId: string } }) {
  return <CustomerMenu restaurantId={params.restaurantId} tableNumber={null} />
}
