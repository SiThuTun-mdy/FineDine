"use client";

import ErrorState, { StaleNotice } from "@/components/states/ErrorState"
import { DashboardSkeleton } from "@/components/states/Skeletons"
import { useLoad } from "@/hooks/useLoad"
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useRealtimeWithPolling } from "@/hooks/useRealtimeWithPolling";
import { createClient } from "@/lib/supabase/client";
import {
  AlertCircle,
  CheckCircle,
  ChefHat,
  Clock,
  Flame,
  Loader2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useFormat } from '@/lib/useFormat'
import { useOrderPlace } from '@/lib/useOrderPlace'
import { useTranslations } from 'next-intl'
import { useServerMessage } from '@/lib/useServerMessage'
import { localizedText } from '@restaurant-qr/shared'
import type { Translations } from '@restaurant-qr/shared'

interface OrderItem {
  id: string;
  quantity: number;
  special_instructions: string | null;
  menu_item: {
    translations?: Translations;
    name: string;
  };
}

interface Order {
  id: string;
  status: string;
  created_at: string;
  special_instructions: string | null;
  pickup_number: number | null;
  table: {
    table_number: number;
    name: string | null;
  } | null;
  order_items: OrderItem[];
}

const statusConfig: Record<
  string,
  { bg: string; text: string; icon: React.ReactNode }
> = {
  PENDING: {
    bg: "bg-yellow-100",
    text: "text-yellow-700",
    icon: <Clock className="h-4 w-4" />,
  },
  ACCEPTED: {
    bg: "bg-blue-100",
    text: "text-blue-700",
    icon: <CheckCircle className="h-4 w-4" />,
  },
  PREPARING: {
    bg: "bg-orange-100",
    text: "text-orange-700",
    icon: <Flame className="h-4 w-4" />,
  },
  READY: {
    bg: "bg-green-100",
    text: "text-green-700",
    icon: <CheckCircle className="h-4 w-4" />,
  },
};

const nextStatus: Record<string, string> = {
  PENDING: "ACCEPTED",
  ACCEPTED: "PREPARING",
  PREPARING: "READY",
};

const nextStatusLabel: Record<string, 'askAccept' | 'askCooking' | 'askReady'> = {
  PENDING: 'askAccept',
  ACCEPTED: 'askCooking',
  PREPARING: 'askReady',
};

export default function KitchenDashboard() {
  const tr = useTranslations('app');
  const tStatus = useTranslations('statusCode');
  const say = useServerMessage();
  const format = useFormat()
  const placeName = useOrderPlace()
  const [orders, setOrders] = useState<Order[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rejectingOrderId, setRejectingOrderId] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const supabase = createClient();

  const fetchOrders = async () => {
    // Get current user's restaurant_id
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Not signed in");

    const { data: profile } = await supabase
      .from("profiles")
      .select("restaurant_id")
      .eq("id", user.id)
      .single()
      .throwOnError();

    if (!profile?.restaurant_id) throw new Error("No restaurant");

    const { data } = await supabase
      .from("orders")
      .select(
        `
        id,
        status,
        created_at,
        special_instructions,
        pickup_number,
        table:tables(table_number, name),
        order_items(
          id,
          quantity,
          special_instructions,
          menu_item:menu_items(name, translations)
        )
      `,
      )
      .eq("restaurant_id", profile.restaurant_id)
      .in("status", ["PENDING", "ACCEPTED", "PREPARING"])
      // Take-away orders are cooked only once paid
      .or("order_type.eq.DINE_IN,payment_status.eq.PAID")
      .order("created_at", { ascending: true })
      .throwOnError();

    setOrders(data as unknown as Order[]);
  };

  const { status, stale, reload, retry } = useLoad(fetchOrders);

  useRealtimeWithPolling({
    channelName: "kitchen-orders",
    table: "orders",
    onChange: reload,
  });

  const updateOrderStatus = async (orderId: string, newStatus: string) => {
    setUpdatingOrderId(orderId);
    const response = await fetch(`/api/orders/${orderId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });

    if (!response.ok) {
      const { error } = await response.json();
      setErrorMessage(error?.message ?? tr('updateStatusFailed'));
      setUpdatingOrderId(null);
      return;
    }

    setErrorMessage(null);
    await reload();
    setUpdatingOrderId(null);
  };

  if (status === "loading") return <DashboardSkeleton />;
  if (status === "error") return <ErrorState onRetry={retry} className="min-h-dvh justify-center" />;

  return (
    <div className="min-h-dvh bg-gray-50 pb-12">
      {stale && <StaleNotice onRetry={reload} />}
      {/* Header */}
      <div className="bg-brand-blue">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center h-11 w-11 sm:h-12 sm:w-12 rounded-full bg-white/10 text-white shrink-0">
              <ChefHat className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-white">
                {tr('kitchenDashboard')}
              </h1>
              <p className="text-sm text-white/60 mt-0.5">
                {tr('activeOrderTotal', { count: orders.length, shown: format.number(orders.length) })}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {/* Error message */}
        {errorMessage && (
          <div
            className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl flex items-center gap-3"
            role="alert"
          >
            <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0" />
            <p className="text-red-600 text-sm">{say(errorMessage)}</p>
          </div>
        )}

        {/* Orders grid */}
        {orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="p-6 bg-white border border-gray-200 rounded-2xl mb-4">
              <ChefHat className="h-16 w-16 text-gray-300" />
            </div>
            <p className="text-gray-500 text-lg">{tr('noPendingOrders')}</p>
            <p className="text-gray-400 text-sm mt-1">
              {tr('newOrdersAppear')}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {orders.map((order) => {
              const config = statusConfig[order.status] || statusConfig.PENDING;
              return (
                <div
                  key={order.id}
                  className="bg-white border border-gray-200 rounded-2xl overflow-hidden"
                >
                  {/* Status indicator bar */}
                  <div className={`h-1.5 ${config.bg}`} />

                  <div className="p-5">
                    {/* Header */}
                    <div className="flex items-start justify-between mb-4">
                      <div>
                        <h3 className="text-xl font-bold text-brand-blue">
                          {placeName(order)}
                        </h3>
                        {order.table?.name && (
                          <p className="text-gray-400 text-xs mt-0.5">
                            {order.table.name}
                          </p>
                        )}
                      </div>
                      <Badge
                        className={`${config.bg} ${config.text} border-0 px-3 py-1.5 font-medium`}
                      >
                        <span className="flex items-center gap-1.5">
                          {config.icon}
                          {tStatus(order.status)}
                        </span>
                      </Badge>
                    </div>

                    {/* Time */}
                    <div className="flex items-center gap-2 text-gray-400 text-xs mb-4">
                      <Clock className="h-3.5 w-3.5" />
                      {format.time(order.created_at)}
                    </div>

                    {/* Order items */}
                    <div className="space-y-2 mb-4 pb-4 border-b border-gray-100">
                      {order.order_items.map((item) => (
                        <div
                          key={item.id}
                          className="text-sm"
                        >
                          <span className="block break-words text-gray-700">
                            <span className="text-brand-orange font-medium">
                              {format.number(item.quantity)}x
                            </span>{" "}
                            {localizedText(item.menu_item, format.locale).name}
                          </span>
                          {item.special_instructions && (
                            <span className="mt-0.5 block break-words text-sm italic text-brand-orange">
                              {item.special_instructions}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Special instructions */}
                    {order.special_instructions && (
                      <div className="mb-4 p-3 bg-brand-orange/[0.08] border border-brand-orange/20 rounded-lg">
                        <p className="text-brand-orange text-sm">
                          {order.special_instructions}
                        </p>
                      </div>
                    )}

                    {/* Action buttons */}
                    <div className="flex flex-wrap gap-2">
                      {nextStatus[order.status] && (
                        <Button
                          className="flex-1 min-h-12 bg-brand-orange hover:bg-orange-600 text-white font-semibold py-2 rounded-xl transition-colors"
                          onClick={() =>
                            updateOrderStatus(
                              order.id,
                              nextStatus[order.status],
                            )
                          }
                          disabled={updatingOrderId === order.id}
                          aria-label={tr('markOrderAs', { status: tStatus(nextStatus[order.status]) })}
                        >
                          {updatingOrderId === order.id ? (
                            <Loader2 className="h-4 w-4 mr-1.5 shrink-0 animate-spin" />
                          ) : (
                            <CheckCircle className="h-4 w-4 mr-1.5 shrink-0" />
                          )}
                          <span>
                            {tr(nextStatusLabel[order.status])}
                          </span>
                        </Button>
                      )}

                      {order.status !== "COMPLETED" &&
                        order.status !== "CANCELLED" && (
                          <Button
                            variant="outline"
                            className="flex-1 min-h-12 py-2 rounded-xl border-red-200 text-red-600 hover:bg-red-100 hover:text-red-800 transition-colors"
                            onClick={() => setRejectingOrderId(order.id)}
                            disabled={updatingOrderId === order.id}
                            aria-label={tr('rejectOrderLabel')}
                          >
                            <X className="h-4 w-4 mr-1.5 shrink-0" />
                            <span>{tr('reject')}</span>
                          </Button>
                        )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Reject Order Confirmation Dialog */}
      {rejectingOrderId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setRejectingOrderId(null)}
          />

          {/* Dialog */}
          <div className="relative bg-white border border-gray-200 rounded-2xl p-6 max-w-sm w-full shadow-lg">
            <button
              onClick={() => setRejectingOrderId(null)}
              className="absolute top-2 right-2 flex h-11 w-11 items-center justify-center text-gray-400 hover:text-gray-700"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="text-center">
              <div className="inline-flex items-center justify-center p-3 bg-red-50 rounded-xl mb-4">
                <AlertCircle className="h-8 w-8 text-red-500" />
              </div>
              <h3 className="text-lg font-semibold text-brand-blue mb-2">
                {tr('rejectOrderQuestion')}
              </h3>
              <p className="text-gray-500 text-sm mb-6">
                {tr('rejectOrderBody')}
              </p>
              <div className="flex gap-3">
                <Button
                  variant="ghost"
                  className="flex-1 text-gray-500 hover:text-gray-900 hover:bg-gray-100"
                  onClick={() => setRejectingOrderId(null)}
                >
                  {tr('cancel')}
                </Button>
                <Button
                  className="flex-1 bg-red-500 hover:bg-red-600 text-white"
                  onClick={() => {
                    updateOrderStatus(rejectingOrderId, "CANCELLED");
                    setRejectingOrderId(null);
                  }}
                >
                  {tr('rejectOrder')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
