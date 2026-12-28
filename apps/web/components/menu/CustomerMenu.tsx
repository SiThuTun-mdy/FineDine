'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ShoppingCart, Plus, Minus, ChefHat, Receipt, UtensilsCrossed } from 'lucide-react';
import Image from 'next/image';
import OrderTracker from '@/app/(customer)/[restaurantId]/[tableNumber]/OrderTracker';
import OrderTypeChoice from './OrderTypeChoice';
import { SPECIALS_CATEGORY_ID, toLocalDate, withTodaysSpecials } from '@/lib/todaysSpecials';
import { useFormat } from '@/lib/useFormat'
import { useTranslations } from 'next-intl'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import { localizedText, type Translations } from '@restaurant-qr/shared'

interface MenuItem {
  id: string;
  name: string;
  translations?: Translations;
  description: string;
  price: number;
  image_url: string | null;
  is_available: boolean;
  special_date: string | null;
}

interface Category {
  id: string;
  name: string;
  translations?: Translations;
  sort_order: number;
  items: MenuItem[];
}

interface Restaurant {
  id: string;
  name: string;
  logo_url: string | null;
}

interface CartItem {
  menuItem: MenuItem;
  quantity: number;
  special_instructions: string;
}

/** The guest menu. Without a table number it takes a take-away order. */
export default function CustomerMenu({ restaurantId, tableNumber }: { restaurantId: string; tableNumber: string | null }) {
  const takeaway = tableNumber === null
  const format = useFormat()
  const t = useTranslations('menu');
  const router = useRouter();
  const searchParams = useSearchParams();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [hasOpenBill, setHasOpenBill] = useState(false);
  const [showTracker, setShowTracker] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [tableId, setTableId] = useState<string | null>(null);
  const [chosenDineIn, setChosenDineIn] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const supabase = createClient();

  useEffect(() => {
    const fetchMenu = async () => {
      const { data: restaurantData } = await supabase
        .from('restaurants')
        .select('id, name, logo_url')
        .eq('id', restaurantId)
        .eq('is_active', true)
        .single();

      if (restaurantData) {
        setRestaurant(restaurantData);

        const { data: categoriesData } = await supabase
          .from('categories')
          .select(`
            id,
            name,
            translations,
            sort_order,
            items:menu_items(
              id,
              name,
              translations,
              description,
              price,
              image_url,
              is_available,
              special_date
            )
          `)
          .eq('restaurant_id', restaurantId)
          .eq('is_active', true)
          .order('sort_order', { ascending: true });

        if (categoriesData) {
          const filteredCategories = categoriesData.map((cat) => ({
            ...cat,
            items: cat.items.filter((item: MenuItem) => item.is_available),
          }));
          setCategories(filteredCategories as unknown as Category[]);
        }

        // Look up the table to get tableId — needed to render OrderTracker
        // on subsequent visits
        const { data: tableData } = tableNumber
          ? await supabase
              .from('tables')
              .select('id')
              .eq('restaurant_id', restaurantId)
              .eq('table_number', parseInt(tableNumber))
              .single()
          : { data: null };

        if (tableData) {
          setTableId(tableData.id);

          // An OPEN bill means this table has orders in progress. A paid or
          // released bill is finished, so the customer sees the menu instead.
          const { data: openBill } = await supabase
            .from('bills')
            .select('id')
            .eq('table_id', tableData.id)
            .eq('status', 'OPEN')
            .maybeSingle();

          if (openBill) {
            const { count } = await supabase
              .from('orders')
              .select('id', { count: 'exact', head: true })
              .eq('bill_id', openBill.id)
              .neq('status', 'CANCELLED');

            if (count) {
              setHasOpenBill(true);
              // ?menu=1 is set by "Order more" on the confirmation page
              setShowTracker(searchParams.get('menu') !== '1');
            }
          }
        }
      }

      setLoading(false);
    };

    fetchMenu();
  }, [restaurantId, supabase]);

  // Stale ?orderPlaced=true in URL but no open bill → clean the URL
  const staleOrderParam = !takeaway && !loading && !hasOpenBill && searchParams.get('orderPlaced') === 'true';
  useEffect(() => {
    if (staleOrderParam) {
      router.replace(`/${restaurantId}/${tableNumber}`);
    }
  }, [staleOrderParam, router, restaurantId, tableNumber]);

  const addToCart = (item: MenuItem) => {
    setCart((prev) => {
      const existing = prev.find((ci) => ci.menuItem.id === item.id);
      if (existing) {
        return prev.map((ci) =>
          ci.menuItem.id === item.id
            ? { ...ci, quantity: ci.quantity + 1 }
            : ci
        );
      }
      return [...prev, { menuItem: item, quantity: 1, special_instructions: '' }];
    });
  };

  const updateQuantity = (itemId: string, delta: number) => {
    setCart((prev) => {
      const updated = prev.map((ci) =>
        ci.menuItem.id === itemId
          ? { ...ci, quantity: Math.max(0, ci.quantity + delta) }
          : ci
      );
      return updated.filter((ci) => ci.quantity > 0);
    });
  };

  const updateSpecialInstructions = (itemId: string, instructions: string) => {
    setCart((prev) =>
      prev.map((ci) =>
        ci.menuItem.id === itemId ? { ...ci, special_instructions: instructions } : ci
      )
    );
  };

  const removeFromCart = (itemId: string) => {
    setCart((prev) => prev.filter((ci) => ci.menuItem.id !== itemId));
  };

  const getCartTotal = () => {
    return cart.reduce(
      (sum, item) => sum + item.menuItem.price * item.quantity,
      0
    );
  };

  const placeOrder = async () => {
    if (cart.length === 0) return;

    setSubmitting(true);

    const items = cart.map((item) => ({
      menu_item_id: item.menuItem.id,
      quantity: item.quantity,
      special_instructions: item.special_instructions || null,
    }));

    if (tableNumber === null) {
      const { data, error } = await supabase.rpc('create_takeaway_order', {
        p_restaurant_id: restaurantId,
        p_customer_name: customerName,
        p_items: items,
      });
      if (error) {
        setErrorMessage(format.locale === 'en' ? error.message : t('orderFailed'));
        setSubmitting(false);
      } else {
        router.push(`/order/takeaway/${data}`);
      }
      return;
    }

    // Find or create table
    const { data: tableData } = await supabase
      .from('tables')
      .select('id')
      .eq('restaurant_id', restaurantId)
      .eq('table_number', parseInt(tableNumber))
      .single();

    if (!tableData) {
      setErrorMessage(t('tableNotFound'));
      setSubmitting(false);
      return;
    }

    setTableId(tableData.id);

    // Call the create_order_with_session function
    const { data, error } = await supabase.rpc('create_order_with_session', {
      p_restaurant_id: restaurantId,
      p_table_id: tableData.id,
      p_items: items,
    });

    if (error) {
      // Database messages are English only
      setErrorMessage(format.locale === 'en' ? error.message : t('orderFailed'));
    } else {
      router.push(`/order/confirmation/${data}`);
      setCart([]);
      setErrorMessage(null);
    }

    setSubmitting(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-brand-blue/5 to-transparent">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-blue"></div>
      </div>
    );
  }

  if (!restaurant) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <UtensilsCrossed className="h-10 w-10 mx-auto text-gray-300 mb-3" />
          <h1 className="text-2xl font-bold mb-2">{t('notFoundTitle')}</h1>
          <p className="text-gray-500">{t('notFoundBody')}</p>
        </div>
      </div>
    );
  }

  if (showTracker && tableId && tableNumber) {
    return (
      <OrderTracker
        restaurantId={restaurantId}
        tableId={tableId}
        tableNumber={tableNumber}
        onOrderMore={() => setShowTracker(false)}
      />
    );
  }

  // Ask a new table visit how they will eat. With a bill already open they are dining in.
  const returning = searchParams.get('menu') === '1' || searchParams.get('orderPlaced') === 'true';
  if (!takeaway && !hasOpenBill && !chosenDineIn && !returning) {
    return (
      <OrderTypeChoice
        restaurantId={restaurantId}
        restaurantName={restaurant.name}
        onDineIn={() => setChosenDineIn(true)}
      />
    );
  }

  const menuSections = withTodaysSpecials(categories, toLocalDate(new Date())).map((section) =>
    section.id === SPECIALS_CATEGORY_ID
      ? { ...section, name: t('specials') }
      : { ...section, name: localizedText(section, format.locale).name }
  );

  return (
    <div className="min-h-screen bg-gray-50 pb-32">
      {/* Header + category quick-jump */}
      <div className="sticky top-0 z-10">
        <div className="bg-brand-blue shadow-sm">
          <div className="max-w-4xl mx-auto px-4 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {restaurant.logo_url ? (
                  <Image
                    src={restaurant.logo_url}
                    alt={`${restaurant.name} logo`}
                    width={40}
                    height={40}
                    className="rounded-full object-cover ring-2 ring-white/20"
                  />
                ) : (
                  <div className="flex items-center justify-center h-10 w-10 rounded-full bg-white/10 text-brand-orange">
                    <ChefHat className="h-5 w-5" />
                  </div>
                )}
                <div>
                  <h1 className="text-xl font-bold text-white">{restaurant.name}</h1>
                  <span className="inline-block mt-0.5 text-xs font-medium text-brand-blue bg-white/90 rounded-full px-2 py-0.5">
                    {takeaway ? t('takeaway') : t('table', { number: format.number(Number(tableNumber)) })}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
              <LanguageSwitcher />
              {cart.length > 0 && (
                <Badge className="bg-brand-orange gap-1">
                  <ShoppingCart className="h-3 w-3" />
                  {format.number(cart.reduce((sum, item) => sum + item.quantity, 0))}
                </Badge>
              )}
              </div>
            </div>
          </div>
        </div>

        {/* Category quick-jump */}
        <div className="bg-gray-50/95 backdrop-blur border-b border-gray-100">
          <div className="max-w-4xl mx-auto px-4 py-2 flex gap-2 overflow-x-auto">
            {menuSections.map((category) => (
              <a
                key={category.id}
                href={`#category-${category.id}`}
                className="shrink-0 rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-600 hover:border-brand-orange hover:text-brand-orange transition-colors"
              >
                {category.name}
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* Menu */}
      <div className="max-w-4xl mx-auto px-4 py-6 space-y-8">
        {hasOpenBill && (
          <div className="flex items-center justify-between gap-3 flex-wrap rounded-lg border border-brand-blue/20 bg-brand-blue/5 p-3">
            <p className="text-sm text-brand-blue">
              {t('addedToBill')}
            </p>
            <Button size="sm" variant="outline" onClick={() => setShowTracker(true)}>
              <Receipt className="h-4 w-4 mr-1.5" />
              {t('viewOrders')}
            </Button>
          </div>
        )}
        {menuSections.map((category) => (
          <section key={category.id} id={`category-${category.id}`} className="scroll-mt-32">
            <h2 className="text-lg font-bold text-brand-blue mb-3">{category.name}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {category.items.map((item) => {
                const cartItem = cart.find(
                  (ci) => ci.menuItem.id === item.id
                );
                const text = localizedText(item, format.locale);
                return (
                  <Card
                    key={item.id}
                    className="overflow-hidden transition-shadow hover:shadow-md"
                  >
                    <CardContent className="p-3">
                      <div className="flex gap-3">
                        {item.image_url ? (
                          <Image
                            src={item.image_url}
                            alt={text.name}
                            width={64}
                            height={64}
                            className="object-cover rounded-lg h-16 w-16 shrink-0"
                          />
                        ) : (
                          <div className="flex items-center justify-center h-16 w-16 shrink-0 rounded-lg bg-brand-blue/5 text-brand-blue/30">
                            <UtensilsCrossed className="h-6 w-6" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <h3 className="font-medium text-sm">{text.name}</h3>
                          <p className="text-xs text-gray-500 line-clamp-1">
                            {text.description}
                          </p>
                          <div className="flex items-center justify-between mt-1.5">
                            <span className="font-bold text-sm text-brand-blue">
                              {format.money(item.price)}
                            </span>
                            {cartItem ? (
                              <div className="flex items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="rounded-full h-7 w-7 p-0"
                                  onClick={() =>
                                    updateQuantity(item.id, -1)
                                  }
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </Button>
                                <span className="w-5 text-center text-sm font-medium">
                                  {format.number(cartItem.quantity)}
                                </span>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="rounded-full h-7 w-7 p-0"
                                  onClick={() =>
                                    updateQuantity(item.id, 1)
                                  }
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            ) : (
                              <Button
                                size="sm"
                                className="rounded-full h-7 px-3 text-xs bg-brand-orange hover:bg-brand-orange/90"
                                onClick={() => addToCart(item)}
                              >
                                <Plus className="h-3.5 w-3.5 mr-1" />
                                {t('add')}
                              </Button>
                            )}
                          </div>
                          {cartItem && (
                            <input
                              type="text"
                              placeholder={t('instructionsPlaceholder')}
                              value={cartItem.special_instructions}
                              onChange={(e) => updateSpecialInstructions(item.id, e.target.value)}
                              className="mt-2 w-full text-xs border rounded px-2 py-1.5 min-h-[36px]"
                              aria-label={t('instructionsLabel', { name: text.name })}
                            />
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* Cart Footer */}
      {cart.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t-2 border-brand-blue shadow-lg">
          <div className="max-w-4xl mx-auto px-4 py-4">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="relative flex items-center justify-center h-9 w-9 rounded-full bg-brand-blue/10 text-brand-blue">
                  <ShoppingCart className="h-4 w-4" />
                </div>
                <span className="font-medium">
                  {t('items', { count: format.number(cart.reduce((sum, item) => sum + item.quantity, 0)) })}
                </span>
              </div>
              <span className="font-bold text-lg text-brand-blue">{format.money(getCartTotal())}</span>
            </div>
            {takeaway && (
              <input
                type="text"
                maxLength={60}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={t('namePlaceholder')}
                aria-label={t('namePlaceholder')}
                className="mb-3 w-full rounded-md border px-3 py-2 text-sm"
              />
            )}
            {errorMessage && (
              <div
                className="mb-3 p-3 text-sm rounded-md text-red-600 bg-red-50"
                role="alert"
              >
                {errorMessage}
              </div>
            )}
            <Button
              className="w-full bg-brand-orange hover:bg-brand-orange/90"
              size="lg"
              onClick={placeOrder}
              disabled={submitting}
            >
              {submitting ? t('placing') : t('placeOrder')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
