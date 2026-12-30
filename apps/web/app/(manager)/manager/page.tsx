'use client';

import ErrorState, { StaleNotice } from '@/components/states/ErrorState'
import { DashboardSkeleton, RowsSkeleton } from '@/components/states/Skeletons'
import { useLoad } from '@/hooks/useLoad'
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  BarChart3,
  Clock,
  CreditCard,
  CheckCircle,
  AlertCircle,
  TrendingUp,
  Receipt,
} from 'lucide-react';
import type { OrderDetail } from '@/lib/services/orderDetailService';
import TopDishesCard from './TopDishesCard';
import ReportsLink from '@/components/reports/ReportsLink';
import TodaysSpecialsCard from '@/components/menu/TodaysSpecialsCard';
import SoldOutCard from '@/components/menu/SoldOutCard';
import { useFormat } from '@/lib/useFormat'
import { useOrderPlace } from '@/lib/useOrderPlace'
import { countsAsSale, isActiveOrder } from '@/lib/orderKind'
import { useTranslations } from 'next-intl'
import { useServerMessage } from '@/lib/useServerMessage'
import { localizedText } from '@restaurant-qr/shared'

interface Order {
  id: string;
  status: string;
  payment_status: string;
  created_at: string;
  pickup_number: number | null;
  order_type: string;
  table: {
    table_number: number;
    name?: string | null;
  } | null;
  order_items: {
    quantity: number;
    unit_price: number;
  }[];
}

interface DailyStats {
  totalOrders: number;
  completedOrders: number;
  activeOrders: number;
  totalRevenue: number;
  averageOrderValue: number;
}

export default function ManagerDashboard() {
  const tr = useTranslations('app');
  const tStatus = useTranslations('statusCode');
  const say = useServerMessage();
  const format = useFormat()
  const placeName = useOrderPlace()
  const [orders, setOrders] = useState<Order[]>([]);
  const [stats, setStats] = useState<DailyStats>({
    totalOrders: 0,
    completedOrders: 0,
    activeOrders: 0,
    totalRevenue: 0,
    averageOrderValue: 0,
  });
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<OrderDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const supabase = createClient();

  const openOrderDetail = async (orderId: string) => {
    setDetailLoading(true);
    setDetailError(null);
    const response = await fetch(`/api/orders/${orderId}`);

    if (!response.ok) {
      const { error } = await response.json();
      setDetailError(error?.message ?? tr('loadOrderFailed'));
      setDetailLoading(false);
      return;
    }

    const { data } = (await response.json()) as { data: OrderDetail };
    setSelectedOrder(data);
    setDetailLoading(false);
  };

  const fetchData = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) throw new Error('Not signed in');

      const { data: profile } = await supabase
        .from('profiles')
        .select('restaurant_id')
        .eq('id', user.id)
        .single()
        .throwOnError();

      if (!profile?.restaurant_id) throw new Error('No restaurant');

      setRestaurantId(profile.restaurant_id);

      // Fetch today's orders
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const { data: ordersData } = await supabase
        .from('orders')
        .select(`
          id,
          status,
          payment_status,
          created_at,
          order_type,
          pickup_number,
          table:tables(table_number),
          order_items(quantity, unit_price)
        `)
        .eq('restaurant_id', profile.restaurant_id)
        .gte('created_at', today.toISOString())
        .order('created_at', { ascending: false })
        .throwOnError();

      if (ordersData) {
        const orders = ordersData as unknown as Order[];
        setOrders(orders);

        // Calculate stats
        const completed = orders.filter(countsAsSale);
        const active = orders.filter(isActiveOrder);

        const totalRevenue = completed.reduce((sum, o) => {
          const orderTotal = o.order_items.reduce(
            (itemSum, item) =>
              itemSum + item.unit_price * item.quantity,
            0
          );
          return sum + orderTotal;
        }, 0);

        setStats({
          totalOrders: orders.length,
          completedOrders: orders.filter((o) => o.status === 'COMPLETED').length,
          activeOrders: active.length,
          totalRevenue,
          averageOrderValue:
            completed.length > 0 ? totalRevenue / completed.length : 0,
        });
      }
  };

  const { status, stale, reload, retry } = useLoad(fetchData);

  useEffect(() => {
    // Subscribe to real-time updates
    const channel = supabase
      .channel('manager-updates')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
        },
        () => reload()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, reload]);

  if (status === 'loading') return <DashboardSkeleton />;
  if (status === 'error') return <ErrorState onRetry={retry} className="min-h-dvh justify-center" />;

  return (
    <div className="min-h-dvh bg-gray-50 pb-12">
      {stale && <StaleNotice onRetry={reload} />}
      {/* Header */}
      <div className="bg-brand-blue">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center justify-center h-11 w-11 sm:h-12 sm:w-12 rounded-full bg-white/10 text-white shrink-0">
              <BarChart3 className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-white">{tr('managerDashboard')}</h1>
              <p className="text-sm text-white/60 mt-0.5">{tr('performanceToday')}</p>
            </div>
            <div className="ml-auto">
              <ReportsLink href="/manager/reports" />
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 sm:gap-6 mb-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-gray-600">{tr('totalOrders')}</CardTitle>
              <div className="flex items-center justify-center h-8 w-8 rounded-full bg-brand-blue/10 text-brand-blue shrink-0">
                <Clock className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-brand-blue">{format.number(stats.totalOrders)}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-gray-600">{tr('completed')}</CardTitle>
              <div className="flex items-center justify-center h-8 w-8 rounded-full bg-emerald-100 text-emerald-600 shrink-0">
                <CheckCircle className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-emerald-600">
                {format.number(stats.completedOrders)}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-gray-600">{tr('active')}</CardTitle>
              <div className="flex items-center justify-center h-8 w-8 rounded-full bg-brand-orange/10 text-brand-orange shrink-0">
                <AlertCircle className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-brand-orange">
                {format.number(stats.activeOrders)}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-gray-600">{tr('revenue')}</CardTitle>
              <div className="flex items-center justify-center h-8 w-8 rounded-full bg-brand-blue/10 text-brand-blue shrink-0">
                <CreditCard className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-brand-blue">
                {format.money(stats.totalRevenue)}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-gray-600">{tr('avgOrder')}</CardTitle>
              <div className="flex items-center justify-center h-8 w-8 rounded-full bg-brand-blue/10 text-brand-blue shrink-0">
                <TrendingUp className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-brand-blue">
                {format.money(stats.averageOrderValue)}
              </div>
            </CardContent>
          </Card>
        </div>

        {restaurantId && <SoldOutCard restaurantId={restaurantId} />}

        {restaurantId && <TodaysSpecialsCard restaurantId={restaurantId} />}

        {restaurantId && (
          <TopDishesCard restaurantId={restaurantId} refreshKey={orders} />
        )}

        {/* Orders List */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-brand-blue">
              <Receipt className="h-5 w-5" />
              {tr('todaysOrders')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {orders.length === 0 ? (
              <div className="py-10 text-center text-gray-500 flex flex-col items-center gap-2">
                <Receipt className="h-8 w-8 text-gray-300" />
                {tr('noOrdersToday')}
              </div>
            ) : (
              <div className="space-y-3">
                {orders.map((order) => {
                  const orderTotal = order.order_items.reduce(
                    (sum, item) => sum + item.unit_price * item.quantity,
                    0
                  );
                  return (
                    <div
                      key={order.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => openOrderDetail(order.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openOrderDetail(order.id);
                        }
                      }}
                      className="flex items-center justify-between gap-2 flex-wrap p-4 border rounded-lg cursor-pointer hover:bg-brand-blue/5 hover:border-brand-blue/20 transition-colors"
                    >
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="flex items-center justify-center h-9 w-9 rounded-full bg-brand-blue/10 text-brand-blue shrink-0">
                          <Receipt className="h-4 w-4" />
                        </div>
                        <div className="font-medium">
                          {placeName(order)}
                        </div>
                        <div className="text-sm text-gray-500">
                          {format.time(order.created_at)}
                        </div>
                        <div className="text-sm text-gray-500">
                          {tr('itemCount', { count: format.number(order.order_items.length) })}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="font-medium text-brand-blue">
                          {format.money(orderTotal)}
                        </div>
                        <Badge
                          variant={
                            order.status === 'COMPLETED' ? 'default' : 'secondary'
                          }
                        >
                          {tStatus(order.status)}
                        </Badge>
                        <Badge
                          variant={
                            order.payment_status === 'PAID'
                              ? 'default'
                              : 'destructive'
                          }
                        >
                          {tStatus(order.payment_status)}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Dialog
          open={selectedOrder !== null || detailLoading || detailError !== null}
          onOpenChange={(open) => {
            if (!open) {
              setSelectedOrder(null);
              setDetailError(null);
            }
          }}
        >
          <DialogContent>
            {detailLoading && (
              <div className="py-8 flex items-center justify-center">
                <RowsSkeleton className="w-full" />
              </div>
            )}

            {detailError && !detailLoading && (
              <div
                className="p-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-md"
                role="alert"
              >
                {say(detailError)}
              </div>
            )}

            {selectedOrder && !detailLoading && (
              <>
                <DialogHeader>
                  <DialogTitle className="text-brand-blue">
                    {placeName(selectedOrder)}
                    {selectedOrder.table?.name && ` — ${selectedOrder.table.name}`}
                  </DialogTitle>
                </DialogHeader>

                <div className="space-y-4">
                  <div className="flex items-center gap-2 flex-wrap text-sm text-gray-500">
                    <span>
                      {format.dateTime(selectedOrder.created_at)}
                    </span>
                    <Badge
                      variant={
                        selectedOrder.status === 'COMPLETED' ? 'default' : 'secondary'
                      }
                    >
                      {tStatus(selectedOrder.status)}
                    </Badge>
                    <Badge
                      variant={
                        selectedOrder.payment_status === 'PAID' ? 'default' : 'destructive'
                      }
                    >
                      {tStatus(selectedOrder.payment_status)}
                    </Badge>
                  </div>

                  <div className="space-y-2 pb-3 border-b">
                    {selectedOrder.order_items.map((item) => (
                      <div key={item.id} className="text-sm">
                        <div className="flex justify-between">
                          <span>
                            {format.number(item.quantity)}x {localizedText(item.menu_item, format.locale).name}
                          </span>
                          <span>{format.money((item.unit_price * item.quantity))}</span>
                        </div>
                        {item.special_instructions && (
                          <div className="text-xs text-gray-500 italic mt-0.5">
                            {item.special_instructions}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {selectedOrder.special_instructions && (
                    <div className="text-sm text-gray-600 bg-gray-50 border rounded-md p-3">
                      {selectedOrder.special_instructions}
                    </div>
                  )}

                  <div className="flex justify-between font-bold text-brand-blue pt-1">
                    <span>{tr('total')}</span>
                    <span>
                      {format.money(selectedOrder.order_items
                        .reduce((sum, item) => sum + item.unit_price * item.quantity, 0))}
                    </span>
                  </div>
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
