'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Image from 'next/image';
import { ChefHat, Receipt, ShoppingCart, UtensilsCrossed } from 'lucide-react';
import { useTranslations } from 'next-intl'
import { localizedText } from '@restaurant-qr/shared'
import OrderTracker from '@/app/(customer)/[restaurantId]/[tableNumber]/OrderTracker';
import LanguageSwitcher from '@/components/LanguageSwitcher'
import ErrorState, { StaleNotice } from '@/components/states/ErrorState'
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useLoad } from '@/hooks/useLoad'
import { createClient } from '@/lib/supabase/client';
import { SPECIALS_CATEGORY_ID, toLocalDate, withTodaysSpecials } from '@/lib/todaysSpecials';
import { useFormat } from '@/lib/useFormat'
import CartBar from './CartBar'
import MenuItemRow from './MenuItemRow'
import MenuSkeleton from './MenuSkeleton'
import OrderTypeChoice from './OrderTypeChoice'
import type { CartItem, Category, MenuItem } from './types'

interface Restaurant {
  id: string;
  name: string;
  logo_url: string | null;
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
  const [submitting, setSubmitting] = useState(false);
  const [hasOpenBill, setHasOpenBill] = useState(false);
  const [showTracker, setShowTracker] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [tableId, setTableId] = useState<string | null>(null);
  const [chosenDineIn, setChosenDineIn] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const supabase = useRef(createClient()).current;

  // Also run on its own after a refused order, to show what has sold out since the menu opened
  const loadDishes = async () => {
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
          is_sold_out,
          special_date
        )
      `)
      .eq('restaurant_id', restaurantId)
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .throwOnError();

    if (categoriesData) {
      const filteredCategories = categoriesData.map((cat) => ({
        ...cat,
        items: cat.items.filter((item: MenuItem) => item.is_available),
      }));
      setCategories(filteredCategories as unknown as Category[]);
    }
  };

  const { status, stale, reload, retry } = useLoad(async () => {
      // Only a missing restaurant may read as "not found": a failed request throws
      const { data: restaurantData } = await supabase
        .from('restaurants')
        .select('id, name, logo_url')
        .eq('id', restaurantId)
        .eq('is_active', true)
        .maybeSingle()
        .throwOnError();

      if (restaurantData) {
        setRestaurant(restaurantData);

        await loadDishes();

        // Look up the table to get tableId — needed to render OrderTracker
        // on subsequent visits
        const { data: tableData } = tableNumber
          ? await supabase
              .from('tables')
              .select('id')
              .eq('restaurant_id', restaurantId)
              .eq('table_number', parseInt(tableNumber))
              .maybeSingle()
              .throwOnError()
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
            .maybeSingle()
            .throwOnError();

          if (openBill) {
            const { count } = await supabase
              .from('orders')
              .select('id', { count: 'exact', head: true })
              .eq('bill_id', openBill.id)
              .neq('status', 'CANCELLED')
              .throwOnError();

            if (count) {
              setHasOpenBill(true);
              // ?menu=1 is set by "Order more" on the confirmation page
              setShowTracker(searchParams.get('menu') !== '1');
            }
          }
        }
      }
  }, [restaurantId, tableNumber]);

  // Stale ?orderPlaced=true in URL but no open bill → clean the URL
  const staleOrderParam = !takeaway && status === 'ready' && !hasOpenBill && searchParams.get('orderPlaced') === 'true';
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

  const getCartTotal = () => {
    return cart.reduce(
      (sum, item) => sum + item.menuItem.price * item.quantity,
      0
    );
  };

  const soldOutIds = new Set(
    categories.flatMap((category) => category.items).filter((item) => item.is_sold_out).map((item) => item.id)
  );

  // A dish sold out after the guest added it: refresh the menu so the order marks the line.
  // Returns false for any other refusal, or if the refresh failed.
  const showSoldOut = async (message: string) => {
    if (!message.startsWith('Menu item is sold out')) return false;
    try {
      await loadDishes();
      return true;
    } catch {
      return false;
    }
  };

  const placeOrder = async () => {
    if (cart.length === 0) return;

    setSubmitting(true);
    setErrorMessage(null);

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
        if (!(await showSoldOut(error.message))) {
          // Database messages are English only
          setErrorMessage(format.locale === 'en' ? error.message : t('orderFailed'));
        }
        setSubmitting(false);
      } else {
        // As for dine-in: replace the open cart's history entry and stay busy until gone
        router.replace(`/order/takeaway/${data}`);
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
      if (!(await showSoldOut(error.message))) {
        // Database messages are English only
        setErrorMessage(format.locale === 'en' ? error.message : t('orderFailed'));
      }
    } else {
      // Replaces the history entry the open cart added, so Back returns to the menu. The button
      // stays busy until this page is gone, so the order cannot be sent twice.
      router.replace(`/order/confirmation/${data}`);
      return;
    }

    setSubmitting(false);
  };

  // A connection that drops is not a restaurant that does not exist
  if (status === 'loading') return <MenuSkeleton />;
  if (status === 'error') return <ErrorState onRetry={retry} className="min-h-dvh justify-center" />;

  if (!restaurant) {
    return (
      <div className="min-h-dvh flex items-center justify-center">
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
    <div className="flex min-h-dvh flex-col bg-gray-50">
      {stale && <StaleNotice onRetry={reload} />}
      {/* Header + category quick-jump */}
      <div className="sticky top-0 z-10">
        <header className="bg-brand-blue shadow-sm">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-1 px-4 py-4 max-[359px]:gap-0">
            <div className="flex min-w-0 items-center gap-3 max-[359px]:gap-2">
              {restaurant.logo_url ? (
                <Image
                  src={restaurant.logo_url}
                  alt=""
                  width={40}
                  height={40}
                  className="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-white/20"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-brand-orange">
                  <ChefHat aria-hidden="true" className="h-5 w-5" />
                </div>
              )}
              <div className="min-w-0">
                <h1 className="break-words text-xl font-bold text-white">{restaurant.name}</h1>
                <span className="mt-0.5 inline-block rounded-full bg-white/90 px-2 py-0.5 text-xs font-medium text-brand-blue">
                  {takeaway ? t('takeaway') : t('table', { number: format.number(Number(tableNumber)) })}
                </span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {/* Small as before; the invisible ::after keeps it easy to tap */}
              <LanguageSwitcher className="relative min-h-0 after:absolute after:inset-x-0 after:-inset-y-2.5" />
              {cart.length > 0 && (
                <Badge className="gap-1 bg-brand-orange">
                  <ShoppingCart aria-hidden="true" className="h-3 w-3" />
                  {format.number(cart.reduce((sum, item) => sum + item.quantity, 0))}
                </Badge>
              )}
            </div>
          </div>
        </header>

        <nav aria-label={t('categories')} className="border-b border-gray-100 bg-gray-50/95 backdrop-blur">
          <div className="mx-auto flex max-w-4xl gap-2 overflow-x-auto px-4 py-2">
            {menuSections.map((category) => (
              <a
                key={category.id}
                href={`#category-${category.id}`}
                className="relative shrink-0 rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-600 transition-colors after:absolute after:-inset-y-2 after:inset-x-0 hover:border-brand-orange hover:text-brand-orange"
              >
                {category.name}
              </a>
            ))}
          </div>
        </nav>
      </div>

      <main className="mx-auto w-full max-w-4xl flex-1 space-y-8 px-4 py-6">
        {hasOpenBill && (
          <div className="flex items-center justify-between gap-3 flex-wrap rounded-lg border border-brand-blue/20 bg-brand-blue/5 p-3">
            <p className="text-sm text-brand-blue">
              {t('addedToBill')}
            </p>
            <Button variant="outline" onClick={() => setShowTracker(true)}>
              <Receipt aria-hidden="true" className="h-4 w-4 mr-1.5" />
              {t('viewOrders')}
            </Button>
          </div>
        )}
        {menuSections.map((category) => (
          <section key={category.id} id={`category-${category.id}`} className="scroll-mt-32">
            <h2 className="mb-3 text-lg font-bold text-brand-blue">{category.name}</h2>
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {category.items.map((item) => (
                <MenuItemRow
                  key={item.id}
                  item={item}
                  cartItem={cart.find((line) => line.menuItem.id === item.id)}
                  onAdd={() => addToCart(item)}
                  onQuantity={(delta) => updateQuantity(item.id, delta)}
                  onRemark={(remark) => updateSpecialInstructions(item.id, remark)}
                />
              ))}
            </ul>
          </section>
        ))}
      </main>

      <CartBar
        cart={cart}
        soldOutIds={soldOutIds}
        total={getCartTotal()}
        submitting={submitting}
        errorMessage={errorMessage}
        onQuantity={updateQuantity}
        onRemark={updateSpecialInstructions}
        onPlaceOrder={placeOrder}
        customerName={takeaway ? customerName : undefined}
        onCustomerName={setCustomerName}
      />
    </div>
  );
}
