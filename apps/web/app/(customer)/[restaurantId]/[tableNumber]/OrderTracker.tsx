"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useRealtimeWithPolling } from "@/hooks/useRealtimeWithPolling";
import { calculateBill, chargeableOrders, isBillPaid } from "@/lib/bill";
import { createClient } from "@/lib/supabase/client";
import {
  BellRing,
  CheckCircle2,
  ChefHat,
  CircleX,
  Clock,
  Flame,
  PackageCheck,
  Plus,
  Receipt,
  Star,
} from "lucide-react";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useFormat } from '@/lib/useFormat'
import { useTranslations } from 'next-intl'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import ErrorState, { StaleNotice } from '@/components/states/ErrorState'
import { RowsSkeleton } from '@/components/states/Skeletons'
import { useLoad } from '@/hooks/useLoad'
import { localizedText, type Translations } from '@restaurant-qr/shared'

interface TrackedOrderItem {
  id: string;
  quantity: number;
  unit_price: number;
  special_instructions: string | null;
  menu_item: { name: string; translations?: Translations };
}

interface TrackedOrder {
  id: string;
  status: string;
  payment_status: string;
  created_at: string;
  order_items: TrackedOrderItem[];
}

interface OrderTrackerProps {
  restaurantId: string;
  tableId: string;
  tableNumber: string;
  onOrderMore: () => void;
  showConfirmation?: boolean;
  orderId?: string;
}

const STATUS_STEPS = [
  "PENDING",
  "ACCEPTED",
  "PREPARING",
  "READY",
  "COMPLETED",
] as const;

const STATUS_META: Record<
  string,
  { icon: typeof Clock; badge: string; iconWrap: string }
> = {
  PENDING: {
    icon: Clock,
    badge: "bg-yellow-100 text-yellow-800",
    iconWrap: "bg-yellow-100 text-yellow-700",
  },
  ACCEPTED: {
    icon: ChefHat,
    badge: "bg-blue-100 text-blue-800",
    iconWrap: "bg-blue-100 text-blue-700",
  },
  PREPARING: {
    icon: Flame,
    badge: "bg-orange-100 text-orange-800",
    iconWrap: "bg-brand-orange/10 text-brand-orange",
  },
  READY: {
    icon: BellRing,
    badge: "bg-emerald-100 text-emerald-800",
    iconWrap: "bg-emerald-100 text-emerald-700",
  },
  COMPLETED: {
    icon: PackageCheck,
    badge: "bg-gray-100 text-gray-800",
    iconWrap: "bg-gray-100 text-gray-600",
  },
  CANCELLED: {
    icon: CircleX,
    badge: "bg-red-100 text-red-800",
    iconWrap: "bg-red-100 text-red-700",
  },
};

export default function OrderTracker({
  restaurantId,
  tableId,
  tableNumber,
  onOrderMore,
  showConfirmation = false,
  orderId,
}: OrderTrackerProps) {
  const format = useFormat()
  const t = useTranslations("tracker");
  const tReceipt = useTranslations("receipt");
  const tStatus = useTranslations("orderStatus");
  const tPayment = useTranslations("paymentStatus");
  const [orders, setOrders] = useState<TrackedOrder[]>([]);
  const [taxRate, setTaxRate] = useState<number>(0);
  const supabase = createClient();

  // Payment → feedback redirect state
  const [showPaymentAnimation, setShowPaymentAnimation] = useState(false);
  const prevAllPaidRef = useRef<boolean | null>(null);
  const redirectFiredRef = useRef(false);
  const latestOrderIdRef = useRef<string | null>(null);
  const billIdRef = useRef<string | null>(null);

  // Keep latest order ID ref updated for payment transition detection
  useEffect(() => {
    // Cancelled orders cannot be rated, so skip them
    const latest = chargeableOrders(orders).at(-1);
    if (latest) {
      latestOrderIdRef.current = latest.id;
    }
  }, [orders]);

  const bill = calculateBill(orders, taxRate);
  const allPaid = isBillPaid(orders);
  const allCancelled =
    orders.length > 0 && orders.every((o) => o.status === "CANCELLED");

  // Detect payment_status transition from UNPAID → PAID,
  // show success animation, then redirect to feedback page
  useEffect(() => {
    // Skip the very first render — initialize prevAllPaidRef
    if (prevAllPaidRef.current === null) {
      prevAllPaidRef.current = allPaid;
      return;
    }

    const wasUnpaid = !prevAllPaidRef.current;
    prevAllPaidRef.current = allPaid;

    if (allPaid && wasUnpaid && !redirectFiredRef.current) {
      const orderId = latestOrderIdRef.current;
      if (!orderId) return;

      // Show success animation
      setShowPaymentAnimation(true);

      // After 2.5 seconds, check rating status and redirect
      const timer = setTimeout(async () => {
        if (redirectFiredRef.current) return;
        redirectFiredRef.current = true;

        // Check if already rated to prevent duplicate redirects
        try {
          const res = await fetch(`/api/orders/${orderId}/rate`);
          if (res.ok) {
            const data = await res.json();
            if (data.data) {
              // Already rated — just dismiss the animation and stay
              setShowPaymentAnimation(false);
              return;
            }
          }
        } catch {
          // If the rating check fails, still redirect
        }

        window.location.href = `/order/success/${orderId}`;
      }, 2500);

      return () => clearTimeout(timer);
    }
  }, [allPaid]);

  // Auto-redirect to menu after 4 seconds when all orders are cancelled
  useEffect(() => {
    if (allCancelled) {
      const timer = setTimeout(() => {
        window.location.href = `/${restaurantId}/${tableNumber}`;
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [allCancelled, restaurantId, tableNumber]);

  // Throws when something did not arrive, so a failure never reads as "no orders"
  const fetchActiveOrders = async () => {
    const { data: restaurant } = await supabase
      .from("restaurants")
      .select("tax_rate")
      .eq("id", restaurantId)
      .maybeSingle()
      .throwOnError();
    setTaxRate(restaurant?.tax_rate || 0);

    // Follow one bill for as long as this view is open, so it still shows the
    // paid result after the bill closes, and never a later party's bill.
    if (!billIdRef.current) {
      const { data: openBill } = await supabase
        .from("bills")
        .select("id")
        .eq("table_id", tableId)
        .eq("status", "OPEN")
        .maybeSingle()
        .throwOnError();

      if (openBill) {
        billIdRef.current = openBill.id;
      } else {
        const { data: recentBill } = await supabase
          .from("bills")
          .select("id")
          .eq("table_id", tableId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
          .throwOnError();
        billIdRef.current = recentBill?.id ?? null;
      }
    }

    if (billIdRef.current) {
      const { data } = await supabase
        .from("orders")
        .select(
          `
          id,
          status,
          payment_status,
          created_at,
          order_items(
            id,
            quantity,
            unit_price,
            special_instructions,
            menu_item:menu_items(name, translations)
          )
        `,
        )
        .eq("bill_id", billIdRef.current)
        .order("created_at", { ascending: true })
        .throwOnError();

      if (data) {
        setOrders(data as unknown as TrackedOrder[]);
      }
    }

  };

  const { status, stale, reload, retry } = useLoad(fetchActiveOrders, [tableId]);

  useRealtimeWithPolling({
    channelName: `customer-orders-${tableId}`,
    table: "orders",
    onChange: reload,
  });

  if (status === "loading") {
    return <RowsSkeleton rows={5} className="mx-auto max-w-md p-4 pt-16" />;
  }
  if (status === "error") {
    return <ErrorState onRetry={retry} className="min-h-dvh justify-center" />;
  }

  return (
    <div className="min-h-dvh bg-gradient-to-b from-brand-blue/5 via-white to-white p-4">
      {stale && <StaleNotice onRetry={reload} />}
      {/* Payment success animation overlay */}
      {showPaymentAnimation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/95 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="text-center animate-in slide-in-from-bottom-4 duration-500">
            <div className="inline-flex items-center justify-center h-20 w-20 rounded-full bg-emerald-100 mb-5 shadow-lg ring-4 ring-emerald-50">
              <CheckCircle2 className="h-10 w-10 text-emerald-600" />
            </div>
            <h2 className="text-2xl font-bold text-brand-blue mb-2">
              {t("paymentSuccessful")}
            </h2>
            <p className="text-gray-500 mb-1">
              {t("thanksDining")}
            </p>
            <p className="text-sm text-gray-400 animate-pulse">
              {t("redirecting")}
            </p>
          </div>
        </div>
      )}
      <div className="max-w-md mx-auto space-y-4 py-6">
        <div className="flex justify-end">
          <LanguageSwitcher />
        </div>
        {/* Confirmation Header - shows when coming from Track Order button */}
        {showConfirmation && (
          <div className="text-center animate-slide-up">
            <div className="inline-flex items-center justify-center h-16 w-16 rounded-full bg-emerald-100 mb-3 shadow-md">
              <CheckCircle2 className="h-8 w-8 text-emerald-600" />
            </div>
            <h1 className="text-2xl font-bold text-brand-blue">{t("orderPlaced")}</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              {t("orderPlacedBody")}
            </p>
            {orderId && (
              <a
                href={`/order/confirmation/${orderId}`}
                className="inline-block mt-4 text-sm font-medium text-brand-orange hover:underline"
              >
                {t("viewConfirmed")}
              </a>
            )}
          </div>
        )}

        {/* <div className="text-center animate-slide-up">
          <div className="inline-flex items-center justify-center h-16 w-16 rounded-full bg-brand-blue text-white mb-3 shadow-md">
            <Receipt className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-bold text-brand-blue">Order Status</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Track your food as it is made
          </p>
        </div> */}

        {allCancelled ? (
          // All orders cancelled — show dedicated cancelled view
          <Card className="animate-slide-up border-red-200 bg-red-50">
            <CardContent className="py-10 text-center">
              <div className="inline-flex items-center justify-center h-14 w-14 rounded-full bg-red-100 mb-4">
                <CircleX className="h-7 w-7 text-red-500" />
              </div>
              <h2 className="text-lg font-bold text-red-800 mb-1">
                {t("cancelledTitle")}
              </h2>
              <p className="text-sm text-red-600 mb-6">
                {t("cancelledBody")}
              </p>
              <button
                onClick={() => window.location.href = `/${restaurantId}/${tableNumber}`}
                className="w-full bg-brand-blue hover:bg-brand-blue/90 text-white font-medium py-3 px-4 rounded-md transition-colors"
              >
                {t("backToMenu")}
              </button>
            </CardContent>
          </Card>
        ) : orders.length === 0 || allPaid ? (
          allPaid ? (
            // Show payment success
            <Card className="animate-slide-up border-emerald-200 bg-emerald-50">
              <CardContent className="py-6 text-center">
                <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-emerald-100 mb-3">
                  <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                </div>
                <h2 className="text-lg font-bold text-emerald-800">{t("paymentSuccessful")}</h2>
                <p className="text-sm text-emerald-600 mt-1">
                  {t("thanksPayment")}
                </p>
              </CardContent>
            </Card>
          ) : (
            // No orders at all
            <Card className="animate-slide-up">
              <CardContent className="py-10 text-center text-gray-500 flex flex-col items-center gap-2">
                <Receipt className="h-8 w-8 text-gray-300" />
                {t("noOrders")}
              </CardContent>
            </Card>
          )
        ) : (
          orders.map((order, idx) => {
            const meta = STATUS_META[order.status];
            const StatusIcon = meta.icon;
            const currentStepIndex = STATUS_STEPS.indexOf(
              order.status as (typeof STATUS_STEPS)[number],
            );
            return (
              <Card
                key={order.id}
                className="overflow-hidden animate-slide-up"
                style={{
                  animationDelay: `${idx * 60}ms`,
                  animationFillMode: "backwards",
                }}
              >
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 p-4 pb-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`relative flex items-center justify-center h-9 w-9 rounded-full ${meta.iconWrap}`}
                    >
                      {order.status === "PREPARING" && (
                        <span className="absolute inset-0 rounded-full animate-pulse-glow" />
                      )}
                      <StatusIcon className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-base">
                      {t("orderNumber", { number: format.number(idx + 1) })} ·{" "}
                      {format.time(order.created_at)}
                    </CardTitle>
                  </div>
                  <Badge
                    className={meta.badge}
                    aria-label={t("statusLabel", { status: tStatus(order.status) })}
                  >
                    {tStatus(order.status)}
                  </Badge>
                </CardHeader>
                <CardContent className="p-4 pt-0">
                  <div className="space-y-1 text-sm mb-4">
                    {order.order_items.map((item) => (
                      <div key={item.id} className="flex justify-between gap-3">
                        <span className="min-w-0 break-words">
                          {format.number(item.quantity)}x {localizedText(item.menu_item, format.locale).name}
                        </span>
                        <span className="shrink-0">
                          {format.money((item.unit_price * item.quantity))}
                        </span>
                      </div>
                    ))}
                  </div>
                  {order.status !== "CANCELLED" ? (
                    <div
                      className="flex justify-between max-[359px]:flex-col max-[359px]:gap-2"
                      role="list"
                      aria-label={t("progress")}
                    >
                      {STATUS_STEPS.map((step, stepIdx) => {
                        const stepMeta = STATUS_META[step];
                        const StepIcon = stepMeta.icon;
                        const isDone = currentStepIndex > stepIdx;
                        const isCurrent = currentStepIndex === stepIdx;
                        return (
                          <div
                            key={step}
                            role="listitem"
                            className="flex min-w-0 flex-1 flex-col items-center gap-1 max-[359px]:flex-row max-[359px]:gap-2"
                          >
                            <div className="flex items-center w-full max-[359px]:w-auto">
                              <div
                                className={`h-0.5 flex-1 max-[359px]:hidden ${
                                  stepIdx === 0
                                    ? "opacity-0"
                                    : isDone || isCurrent
                                      ? "bg-brand-blue"
                                      : "bg-gray-200"
                                }`}
                              />
                              <div
                                className={`flex items-center justify-center h-7 w-7 shrink-0 rounded-full border-2 transition-colors ${
                                  isDone
                                    ? "bg-brand-blue border-brand-blue text-white"
                                    : isCurrent
                                      ? "border-brand-orange text-brand-orange bg-white"
                                      : "border-gray-200 text-gray-300 bg-white"
                                }`}
                              >
                                {isDone ? (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                ) : (
                                  <StepIcon className="h-3.5 w-3.5" />
                                )}
                              </div>
                              <div
                                className={`h-0.5 flex-1 max-[359px]:hidden ${
                                  stepIdx === STATUS_STEPS.length - 1
                                    ? "opacity-0"
                                    : isDone
                                      ? "bg-brand-blue"
                                      : "bg-gray-200"
                                }`}
                              />
                            </div>
                            <span
                              className={`max-w-full break-words text-center text-[11px] font-medium max-[359px]:text-sm ${
                                isCurrent
                                  ? "text-brand-orange"
                                  : isDone
                                    ? "text-brand-blue"
                                    : "text-gray-400"
                              }`}
                            >
                              {tStatus(step)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 rounded-md px-3 py-2">
                      <CircleX className="h-4 w-4 shrink-0" />
                      {t("wasCancelled")}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })
        )}

        {!allPaid && !allCancelled && (
          <Button
            className="w-full bg-brand-orange hover:bg-brand-orange/90"
            size="lg"
            onClick={onOrderMore}
          >
            <Plus className="h-4 w-4 mr-2" />
            {t("orderMore")}
          </Button>
        )}

        {orders.length > 0 && (
          <Card className="animate-slide-up border-brand-blue/20">
            <CardContent className="py-4">
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">{tReceipt("subtotal")}</span>
                  <span>{format.money(bill.subtotal)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">{tReceipt("tax", { rate: format.number(taxRate * 100, 1) })}</span>
                  <span>{format.money(bill.tax)}</span>
                </div>
                <div className="flex justify-between font-bold text-brand-blue pt-2 border-t border-gray-100">
                  <div className="flex items-center gap-2">
                    <Receipt className="h-4 w-4 text-gray-400" />
                    <span>{allPaid ? t("billPaid") : t("billTotal")}</span>
                  </div>
                  <span>{format.money(bill.total)}</span>
                </div>
              </div>
              <div className="mt-3 flex justify-end">
                <Badge
                  variant={allPaid ? "default" : "outline"}
                  className={allPaid ? "bg-emerald-600 gap-1" : "gap-1"}
                >
                  {allPaid ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <Clock className="h-3 w-3" />
                  )}
                  {tPayment(allPaid ? "PAID" : "UNPAID")}
                </Badge>
              </div>
              {/* {allPaid && orders.length > 0 && (
                <Link
                  href={`/order/success/${orders[0].id}`}
                  className="block mt-3"
                >
                  <button className="w-full flex items-center justify-center gap-2 bg-brand-orange hover:bg-brand-orange/90 text-white font-medium py-2 px-4 rounded-md transition-colors">
                    <Star className="h-4 w-4" />
                    View Receipt & Rate Order
                  </button>
                </Link>
              )} */}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
