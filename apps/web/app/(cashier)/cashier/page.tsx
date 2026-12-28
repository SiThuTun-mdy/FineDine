"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useRealtimeWithPolling } from "@/hooks/useRealtimeWithPolling";
import {
  calculateBill,
  countUnservedOrders,
  groupByBill,
  hasServedOrder,
} from "@/lib/bill";
import { createClient } from "@/lib/supabase/client";
import { CreditCard, DollarSign, Smartphone, Receipt, History } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useFormat } from '@/lib/useFormat'
import { useOrderPlace } from '@/lib/useOrderPlace'
import TakeawayPanel from './TakeawayPanel'
import { parseDecimalInput } from '@restaurant-qr/shared'
import { useTranslations } from 'next-intl'
import { useServerMessage } from '@/lib/useServerMessage'
import { localizedText } from '@restaurant-qr/shared'
import type { Translations } from '@restaurant-qr/shared'

const orderStatusColors: Record<string, string> = {
  PENDING: "bg-yellow-100 text-yellow-800",
  ACCEPTED: "bg-blue-100 text-blue-800",
  PREPARING: "bg-orange-100 text-orange-800",
  READY: "bg-green-50 text-green-700",
  COMPLETED: "bg-gray-100 text-gray-800",
  CANCELLED: "bg-red-100 text-red-800",
};

const paymentStatusColors: Record<string, string> = {
  UNPAID: "bg-yellow-100 text-yellow-800",
  COMPLETED: "bg-green-50 text-green-700",
  REFUNDED: "bg-red-100 text-red-800",
};

// refund_payment() appends notes as "REFUNDED by <user id>: <reason>"; pull
// out just the reason for display so cashiers don't see the internal user id.
function extractRefundReason(notes: string | null): string | null {
  if (!notes) return null;
  const match = notes.match(/REFUNDED by [^:]+:\s*([\s\S]+)$/);
  return match ? match[1].trim() : null;
}

interface OrderItem {
  id: string;
  quantity: number;
  unit_price: number;
  menu_item: {
    translations?: Translations;
    name: string;
  };
}

interface Order {
  id: string;
  bill_id: string | null;
  status: string;
  payment_status: string;
  created_at: string;
  special_instructions: string | null;
  table: {
    table_number: number;
    name: string | null;
  };
  order_items: OrderItem[];
}

interface Bill {
  billId: string;
  orders: Order[];
}

interface RecentPayment {
  id: string;
  total_amount: number;
  payment_status: string;
  notes: string | null;
  order: { pickup_number: number | null; table: { table_number: number } | null };
}

interface RefundTarget {
  id: string;
  place: string;
  amount: number;
}

function CashierDashboardContent() {
  const tr = useTranslations('app');
  const tStatus = useTranslations('statusCode');
  const say = useServerMessage();
  const format = useFormat()
  const placeName = useOrderPlace()
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [taxRate, setTaxRate] = useState<number | null>(null);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [discountText, setDiscountText] = useState("")
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [recentPayments, setRecentPayments] = useState<RecentPayment[]>([]);
  const [refundTarget, setRefundTarget] = useState<RefundTarget | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [refundError, setRefundError] = useState<string | null>(null);
  const [refunding, setRefunding] = useState(false);
  const supabase = createClient();
  const searchParams = useSearchParams();

  const fetchOrders = useCallback(async () => {
    // Get current user's restaurant_id
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data: profile } = await supabase
      .from("profiles")
      .select("restaurant_id")
      .eq("id", user.id)
      .single();

    if (!profile?.restaurant_id) return;

    const { data } = await supabase
      .from("orders")
      .select(
        `
        id,
        bill_id,
        status,
        payment_status,
        created_at,
        special_instructions,
        table:tables(table_number, name),
        order_items(
          id,
          quantity,
          unit_price,
          menu_item:menu_items(name, translations)
        )
      `,
      )
      .eq("restaurant_id", profile.restaurant_id)
      // Take-away orders are handled by their own panel
      .eq("order_type", "DINE_IN")
      .neq("status", "CANCELLED")
      .eq("payment_status", "UNPAID")
      .order("created_at", { ascending: true });

    if (data) {
      setOrders(data as unknown as Order[]);
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchTaxRate = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setTaxRate(0);
      return;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("restaurant_id")
      .eq("id", user.id)
      .single();
    if (!profile?.restaurant_id) {
      setTaxRate(0);
      return;
    }

    const { data: restaurant } = await supabase
      .from("restaurants")
      .select("tax_rate")
      .eq("id", profile.restaurant_id)
      .single();
    if (restaurant) {
      setTaxRate(Number(restaurant.tax_rate));
    } else {
      setTaxRate(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchRecentPayments = useCallback(async () => {
    // Get current user's restaurant_id
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data: profile } = await supabase
      .from("profiles")
      .select("restaurant_id")
      .eq("id", user.id)
      .single();

    if (!profile?.restaurant_id) return;

    const { data } = await supabase
      .from("payments")
      .select(
        "id, total_amount, payment_status, notes, order:orders(pickup_number, table:tables(table_number))",
      )
      .eq("restaurant_id", profile.restaurant_id)
      .in("payment_status", ["COMPLETED", "REFUNDED"])
      .order("created_at", { ascending: false })
      .limit(10);
    if (data) {
      setRecentPayments(data as unknown as RecentPayment[]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const init = async () => {
      await Promise.all([
        fetchOrders(),
        fetchTaxRate(),
        fetchRecentPayments(),
      ]);
      setLoading(false);
    };
    init();
  }, [fetchOrders, fetchTaxRate, fetchRecentPayments]);

  useEffect(() => {
    const orderIdParam = searchParams.get("order");
    if (orderIdParam) {
      const match = orders.find((o) => o.id === orderIdParam);
      if (match) {
        setSelectedBillId(match.bill_id ?? match.id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, searchParams]);

  useRealtimeWithPolling({
    channelName: "cashier-orders",
    table: "orders",
    onChange: fetchOrders,
  });

  useRealtimeWithPolling({
    channelName: "cashier-payments",
    table: "payments",
    onChange: fetchRecentPayments,
  });

  // Show a bill once any of its orders has been served
  const bills: Bill[] = groupByBill(orders).filter((bill) =>
    hasServedOrder(bill.orders),
  );
  const selectedBill =
    bills.find((bill) => bill.billId === selectedBillId) ?? null;
  const summary = selectedBill
    ? calculateBill(selectedBill.orders, taxRate ?? 0, discountAmount)
    : null;
  const unservedCount = selectedBill
    ? countUnservedOrders(selectedBill.orders)
    : 0;

  const processPayment = async (
    method: "CASH" | "CARD" | "DIGITAL_WALLET",
  ) => {
    if (!selectedBill || !summary) return;
    setProcessing(true);

    // Paying any order on a bill settles the whole bill
    const response = await fetch("/api/payments/process", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        order_id: selectedBill.orders[0].id,
        amount: summary.total,
        tax_amount: summary.tax,
        discount_amount: summary.discount,
        payment_method: method,
      }),
    });

    if (!response.ok) {
      const { error } = await response.json();
      setErrorMessage(error?.message ?? tr('paymentFailed'));
      setProcessing(false);
      // The bill may have changed, e.g. a new order was added
      fetchOrders();
      return;
    }

    const paidIds = new Set(selectedBill.orders.map((o) => o.id));
    setOrders((current) => current.filter((o) => !paidIds.has(o.id)));
    setSelectedBillId(null);
    setDiscountAmount(0);
    setDiscountText("");
    setErrorMessage(null);
    setProcessing(false);
    fetchRecentPayments();
  };

  const submitRefund = async () => {
    if (!refundTarget) return;
    if (refundReason.trim().length === 0) {
      setRefundError(tr('refundReasonRequired'));
      return;
    }

    setRefunding(true);
    const response = await fetch(`/api/payments/${refundTarget.id}/refund`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: refundReason }),
    });

    if (!response.ok) {
      const { error } = await response.json();
      setRefundError(error?.message ?? tr('refundFailed'));
      setRefunding(false);
      return;
    }

    setRefunding(false);
    setRefundTarget(null);
    setRefundReason("");
    setRefundError(null);
    fetchRecentPayments();
  };

  if (loading || taxRate === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-brand-blue/5 to-transparent">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-blue"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-12">
      {/* Header */}
      <div className="bg-brand-blue">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center h-11 w-11 sm:h-12 sm:w-12 rounded-full bg-white/10 text-white shrink-0">
              <CreditCard className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-white">{tr('cashierDashboard')}</h1>
              <p className="text-sm text-white/60 mt-0.5">
                {tr('billsAwaiting', { count: bills.length, shown: format.number(bills.length) })}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {errorMessage && (
          <div
            className="mb-6 p-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-md"
            role="alert"
          >
            {say(errorMessage)}
          </div>
        )}

        <TakeawayPanel taxRate={taxRate} onPaymentsChanged={fetchRecentPayments} />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-brand-blue">
              <Receipt className="h-5 w-5" />
              {tr('pendingPayments')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {bills.length === 0 ? (
              <div className="py-10 text-center text-gray-500 flex flex-col items-center gap-2">
                <Receipt className="h-8 w-8 text-gray-300" />
                {tr('noBillsAwaiting')}
              </div>
            ) : (
              <div className="space-y-3">
                {bills.map((bill) => {
                  const [firstOrder] = bill.orders;
                  const itemCount = bill.orders.reduce(
                    (sum, order) => sum + order.order_items.length,
                    0,
                  );
                  const waiting = countUnservedOrders(bill.orders);
                  return (
                    <div
                      key={bill.billId}
                      className="p-4 border rounded-lg cursor-pointer transition-colors hover:bg-brand-blue/5 hover:border-brand-blue/20"
                      onClick={() => setSelectedBillId(bill.billId)}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-3">
                          <div className="flex items-center justify-center h-9 w-9 rounded-full bg-amber-100 text-amber-700 shrink-0">
                            <Receipt className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="font-medium">
                              {tr('table', { number: format.number(firstOrder.table.table_number) })}
                              {firstOrder.table.name && (
                                <span className="text-sm text-gray-500 ml-2">
                                  ({firstOrder.table.name})
                                </span>
                              )}
                            </div>
                            <div className="text-sm text-gray-500">
                              {tr('ordersAndItems', {
                                orders: bill.orders.length,
                                shownOrders: format.number(bill.orders.length),
                                items: itemCount,
                                shownItems: format.number(itemCount),
                              })} •{" "}
                              {format.time(
                                firstOrder.created_at,
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-brand-blue">
                            {format.money(calculateBill(
                              bill.orders,
                              taxRate,
                            ).total)}
                          </div>
                          <Badge
                            className={
                              orderStatusColors[waiting > 0 ? "PREPARING" : "READY"]
                            }
                          >
                            {waiting > 0 ? tr('notReadyCount', { count: format.number(waiting) }) : tr('readyBadge')}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Dialog
          open={selectedBill !== null}
          onOpenChange={(open) => {
            if (!open) {
              setSelectedBillId(null);
              setDiscountAmount(0);
              setDiscountText("");
            }
          }}
        >
          <DialogContent>
            {selectedBill && summary && (
              <>
                <DialogHeader>
                  <DialogTitle className="text-brand-blue">
                    {tr('paymentSummary', { number: format.number(selectedBill.orders[0].table.table_number) })}
                  </DialogTitle>
                </DialogHeader>

                <div className="space-y-4">
                  <div className="pb-4 border-b">
                    <div className="space-y-3 text-sm max-h-64 overflow-y-auto">
                      {selectedBill.orders.map((order, idx) => (
                        <div key={order.id} className="space-y-1">
                          <div className="flex items-center justify-between text-gray-500">
                            <span>
                              {tr('orderNumber', { number: format.number(idx + 1) })} •{" "}
                              {format.time(order.created_at)}
                            </span>
                            <Badge className={orderStatusColors[order.status]}>
                              {tStatus(order.status)}
                            </Badge>
                          </div>
                          {order.order_items.map((item) => (
                            <div key={item.id} className="flex justify-between">
                              <span>
                                {format.number(item.quantity)}x {localizedText(item.menu_item, format.locale).name}
                              </span>
                              <span>
                                {format.money((item.unit_price * item.quantity))}
                              </span>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="discount" className="text-sm font-medium">
                      {tr('discountKs')}
                    </label>
                    <Input
                      id="discount"
                      type="text"
                      inputMode="decimal"
                      value={discountText}
                      onChange={(e) => {
                        setDiscountText(e.target.value)
                        setDiscountAmount(parseDecimalInput(e.target.value) ?? 0)
                      }}
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span>{tr('subtotal')}</span>
                      <span>
                        {format.money(summary.subtotal)}
                      </span>
                    </div>
                    {summary.discount > 0 && (
                      <div className="flex justify-between text-sm text-green-700">
                        <span>{tr('discount')}</span>
                        <span>
                          -
                          {format.money(summary.discount)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm">
                      <span>{tr('taxRate', { rate: format.number((taxRate ?? 0) * 100, 1) })}</span>
                      <span>
                        {format.money(summary.tax)}
                      </span>
                    </div>
                    <div className="flex justify-between font-bold text-lg pt-2 border-t">
                      <span>{tr('total')}</span>
                      <span className="text-brand-blue">
                        {format.money(summary.total)}
                      </span>
                    </div>
                  </div>

                  {unservedCount > 0 && (
                    <p
                      className="p-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md"
                      role="status"
                    >
                      {tr('unservedNotice', { count: unservedCount, shown: format.number(unservedCount) })}
                    </p>
                  )}

                  {errorMessage && (
                    <p
                      className="p-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-md"
                      role="alert"
                    >
                      {say(errorMessage)}
                    </p>
                  )}

                  <div className="space-y-2 pt-2">
                    <Button
                      className="w-full bg-brand-orange hover:bg-brand-orange/90"
                      onClick={() => processPayment("CASH")}
                      disabled={processing || unservedCount > 0}
                    >
                      <DollarSign className="h-4 w-4 mr-2" />
                      {tr('cash')}
                    </Button>
                    <Button
                      className="w-full"
                      variant="outline"
                      onClick={() => processPayment("CARD")}
                      disabled={processing || unservedCount > 0}
                    >
                      <CreditCard className="h-4 w-4 mr-2" />
                      {tr('card')}
                    </Button>
                    <Button
                      className="w-full"
                      variant="outline"
                      onClick={() => processPayment("DIGITAL_WALLET")}
                      disabled={processing || unservedCount > 0}
                    >
                      <Smartphone className="h-4 w-4 mr-2" />
                      {tr('wallet')}
                    </Button>
                  </div>
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>

        <Dialog
          open={refundTarget !== null}
          onOpenChange={(open) => {
            if (!open) {
              setRefundTarget(null);
              setRefundReason("");
              setRefundError(null);
            }
          }}
        >
          <DialogContent>
            {refundTarget && (
              <>
                <DialogHeader>
                  <DialogTitle className="text-brand-blue">
                    {refundTarget.place} · {format.money(refundTarget.amount)}
                  </DialogTitle>
                </DialogHeader>

                <div className="space-y-4">
                  <div className="space-y-1">
                    <label
                      htmlFor="refund-reason"
                      className="text-sm font-medium"
                    >
                      {tr('reasonLabel')}
                    </label>
                    <Input
                      id="refund-reason"
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                      placeholder={tr('reasonExample')}
                    />
                  </div>

                  {refundError && (
                    <div
                      className="p-3 text-sm text-red-600 bg-red-50 rounded-md"
                      role="alert"
                    >
                      {say(refundError)}
                    </div>
                  )}

                  <div className="flex gap-2 justify-end pt-2">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setRefundTarget(null);
                        setRefundReason("");
                        setRefundError(null);
                      }}
                      disabled={refunding}
                    >
                      {tr('cancel')}
                    </Button>
                    <Button
                      variant="destructive"
                      onClick={submitRefund}
                      disabled={refunding}
                    >
                      {refunding ? tr('processing') : tr('confirmRefund')}
                    </Button>
                  </div>
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>

        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-brand-blue">
              <History className="h-5 w-5" />
              {tr('recentPayments')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {recentPayments.length === 0 ? (
              <div className="py-6 text-center text-gray-500 flex flex-col items-center gap-2">
                <History className="h-6 w-6 text-gray-300" />
                {tr('noRecentPayments')}
              </div>
            ) : (
              <div className="space-y-2">
                {recentPayments.map((payment) => {
                  const refundReason =
                    payment.payment_status === "REFUNDED"
                      ? extractRefundReason(payment.notes)
                      : null;
                  return (
                  <div
                    key={payment.id}
                    className="flex items-center justify-between gap-2 flex-wrap p-2 border-b last:border-0"
                  >
                    <span className="flex flex-col gap-0.5">
                      <span className="flex items-center gap-2">
                        <span className="flex items-center justify-center h-7 w-7 rounded-full bg-emerald-100 text-emerald-700 shrink-0">
                          <DollarSign className="h-3.5 w-3.5" />
                        </span>
                        {placeName(payment.order)} · {format.money(Number(payment.total_amount))}
                        {payment.payment_status === "REFUNDED" && (
                          <Badge className={paymentStatusColors["REFUNDED"]}>
                            {tr('refunded')}
                          </Badge>
                        )}
                      </span>
                      {refundReason && (
                        <span className="text-xs text-gray-500 pl-9">
                          {tr('reasonIs', { reason: refundReason })}
                        </span>
                      )}
                    </span>
                    {payment.payment_status === "COMPLETED" && (
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => {
                          setRefundTarget({
                            id: payment.id,
                            place: placeName(payment.order),
                            amount: Number(payment.total_amount),
                          });
                          setRefundReason("");
                          setRefundError(null);
                        }}
                      >
                        {tr('refund')}
                      </Button>
                    )}
                  </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function CashierDashboard() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-brand-blue/5 to-transparent">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-blue"></div>
        </div>
      }
    >
      <CashierDashboardContent />
    </Suspense>
  );
}
