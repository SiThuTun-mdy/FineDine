'use client';

import ErrorState, { StaleNotice } from '@/components/states/ErrorState'
import { DashboardSkeleton } from '@/components/states/Skeletons'
import { useLoad } from '@/hooks/useLoad'
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Store,
  UtensilsCrossed,
  Users,
  BarChart3,
  ImagePlus,
  Loader2,
} from 'lucide-react';
import MenuManagementTab from './MenuManagementTab';
import TodaysSpecialsCard from '@/components/menu/TodaysSpecialsCard';
import SoldOutCard from '@/components/menu/SoldOutCard';
import Image from 'next/image';
import TableManagementTab from './TableManagementTab';
import ReportsLink from '@/components/reports/ReportsLink';
import StaffManagementTab from './StaffManagementTab';
import { useFormat } from '@/lib/useFormat'
import DefaultLanguageSetting from './DefaultLanguageSetting'
import { useTranslations } from 'next-intl'
import { useServerMessage } from '@/lib/useServerMessage'
import { IMAGE_ACCEPT, IMAGE_MAX_MB, checkImage, uploadImage } from '@/lib/uploadImage'

interface Restaurant {
  id: string;
  name: string;
  description: string;
  logo_url: string | null;
  is_active: boolean;
  tax_rate: number;
  default_locale: 'en' | 'my';
}

interface Stats {
  totalOrders: number;
  activeOrders: number;
  totalRevenue: number;
  totalStaff: number;
}


export default function OwnerDashboard() {
  const tr = useTranslations('app');
  const say = useServerMessage();
  const format = useFormat()
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [stats, setStats] = useState<Stats>({
    totalOrders: 0,
    activeOrders: 0,
    totalRevenue: 0,
    totalStaff: 0,
  });
  const [uploading, setUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const supabase = createClient();

  const fetchData = async () => {
      // Get current user's restaurant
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

      // Fetch restaurant details
      const { data: restaurantData } = await supabase
        .from('restaurants')
        .select('*')
        .eq('id', profile.restaurant_id)
        .single()
        .throwOnError();

      if (restaurantData) {
        setRestaurant(restaurantData);

        // Fetch stats
        const [ordersResult, activeOrdersResult, revenueResult, staffResult] =
          await Promise.all([
            supabase
              .from('orders')
              .select('*', { count: 'exact', head: true })
              .eq('restaurant_id', profile.restaurant_id),
            supabase
              .from('orders')
              .select('*', { count: 'exact', head: true })
              .eq('restaurant_id', profile.restaurant_id)
              .not('status', 'in', '(COMPLETED,CANCELLED)')
              .or('order_type.eq.DINE_IN,payment_status.neq.UNPAID'),
            supabase
              .from('payments')
              .select('total_amount')
              .eq('restaurant_id', profile.restaurant_id)
              .eq('payment_status', 'COMPLETED'),
            supabase
              .from('profiles')
              .select('*', { count: 'exact', head: true })
              .eq('restaurant_id', profile.restaurant_id)
              .neq('role', 'customer'),
          ]);

        const failed = [ordersResult, activeOrdersResult, revenueResult, staffResult].find((r) => r.error);
        if (failed) throw failed.error;

        setStats({
          totalOrders: ordersResult.count || 0,
          activeOrders: activeOrdersResult.count || 0,
          totalRevenue:
            revenueResult.data?.reduce((sum, p) => sum + p.total_amount, 0) || 0,
          totalStaff: staffResult.count || 0,
        });
      }
  };

  const { status, stale, reload, retry } = useLoad(fetchData);

  const parseError = async (res: Response): Promise<string> => {
    try {
      const body = await res.json();
      return body?.error?.message || body?.message || tr('uploadFailed', { status: res.status });
    } catch {
      return tr('uploadFailed', { status: res.status });
    }
  };

  const showSuccess = (message: string) => {
    setSuccessMessage(message);
    setTimeout(() => setSuccessMessage(null), 3000);
  };

  const uploadLogo = async (file: File) => {
    if (!restaurantId) return;

    const problem = checkImage('restaurant-logos', file);
    if (problem) {
      setErrorMessage(problem === 'type'
        ? tr('imageTypes')
        : tr('fileTooLarge', { size: IMAGE_MAX_MB['restaurant-logos'] }));
      return;
    }

    setUploading(true);
    setErrorMessage(null);

    const upload = await uploadImage('restaurant-logos', restaurantId, file);
    if (!upload.ok) {
      setErrorMessage(upload.message ?? tr('uploadFailed', { status: upload.status }));
      setUploading(false);
      return;
    }
    const publicUrl = upload.url;

    const updateResponse = await fetch(`/api/restaurants/${restaurantId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ logo_url: publicUrl }),
    });

    if (!updateResponse.ok) {
      const errorMsg = await parseError(updateResponse);
      setErrorMessage(errorMsg);
      setUploading(false);
      return;
    }

    await reload();
    setUploading(false);
    showSuccess(tr('logoUploaded'));
  };

  if (status === 'loading') return <DashboardSkeleton />;
  if (status === 'error') return <ErrorState onRetry={retry} className="min-h-dvh justify-center" />;

  return (
    <div className="min-h-dvh bg-gray-50 pb-12">
      {stale && <StaleNotice onRetry={reload} />}
      {/* Header */}
      <div className="bg-brand-blue">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3">
              {restaurant?.logo_url ? (
                <div className="flex items-center justify-center h-11 w-11 sm:h-12 sm:w-12 rounded-full bg-white/10 shrink-0 overflow-hidden">
                  <Image
                    src={restaurant.logo_url}
                    alt={tr('logoAlt', { name: restaurant.name })}
                    width={48}
                    height={48}
                    className="rounded-full object-cover"
                  />
                </div>
              ) : (
                <div className="flex items-center justify-center h-11 w-11 sm:h-12 sm:w-12 rounded-full bg-white/10 text-white shrink-0">
                  <Store className="h-5 w-5 sm:h-6 sm:w-6" />
                </div>
              )}
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-white">{restaurant?.name || tr('myRestaurant')}</h1>
                <p className="text-sm text-white/60 mt-0.5">{tr('ownerDashboard')}</p>
              </div>
            </div>
            <div className="flex flex-col items-start sm:items-end gap-1">
              <ReportsLink href="/owner/reports" />
              <label className="inline-flex">
                <input
                  type="file"
                  accept={IMAGE_ACCEPT}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    // Clear it so the same file can be picked again after an error
                    e.target.value = '';
                    if (file) uploadLogo(file);
                  }}
                  disabled={uploading}
                />
                <span className={`flex items-center justify-center h-11 w-11 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer ${uploading ? 'opacity-50 cursor-not-allowed' : ''}`}>
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ImagePlus className="h-4 w-4" />
                  )}
                </span>
              </label>
              <span className="text-xs text-white/50">{tr('logoHint')}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {errorMessage && (
          <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-md text-sm">
            {say(errorMessage)}
          </div>
        )}

        {successMessage && (
          <div className="mb-4 p-3 bg-green-50 text-green-700 rounded-md text-sm">
            {say(successMessage)}
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-6 mb-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-gray-600">{tr('totalOrders')}</CardTitle>
              <div className="flex items-center justify-center h-8 w-8 rounded-full bg-brand-blue/10 text-brand-blue shrink-0">
                <UtensilsCrossed className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-brand-blue">{format.number(stats.totalOrders)}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-gray-600">{tr('activeOrders')}</CardTitle>
              <div className="flex items-center justify-center h-8 w-8 rounded-full bg-brand-orange/10 text-brand-orange shrink-0">
                <BarChart3 className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-brand-orange">{format.number(stats.activeOrders)}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-gray-600">{tr('totalRevenue')}</CardTitle>
              <div className="flex items-center justify-center h-8 w-8 rounded-full bg-emerald-100 text-emerald-600 shrink-0">
                <BarChart3 className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-emerald-600">
                {format.money(stats.totalRevenue)}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-gray-600">{tr('totalStaff')}</CardTitle>
              <div className="flex items-center justify-center h-8 w-8 rounded-full bg-brand-blue/10 text-brand-blue shrink-0">
                <Users className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-brand-blue">{format.number(stats.totalStaff)}</div>
            </CardContent>
          </Card>
        </div>

        {/* Quick Actions */}
        <Tabs defaultValue="menu" className="space-y-6">
          <TabsList className="flex w-full bg-white border border-gray-200 rounded-2xl p-1.5 shadow-sm">
            <TabsTrigger
              value="menu"
              className="flex min-w-0 flex-col items-center gap-1 text-xs font-medium flex-1 sm:flex-row sm:gap-2 sm:text-sm justify-center rounded-xl px-1 py-2 transition-all data-[state=active]:bg-brand-blue data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-brand-blue/20 data-[state=inactive]:text-gray-500 data-[state=inactive]:hover:text-gray-700 data-[state=inactive]:hover:bg-gray-50"
            >
              <UtensilsCrossed className="h-4 w-4 shrink-0" />
              <span className="break-words">{tr('menuManagement')}</span>
            </TabsTrigger>
            <TabsTrigger
              value="tables"
              className="flex min-w-0 flex-col items-center gap-1 text-xs font-medium flex-1 sm:flex-row sm:gap-2 sm:text-sm justify-center rounded-xl px-1 py-2 transition-all data-[state=active]:bg-brand-blue data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-brand-blue/20 data-[state=inactive]:text-gray-500 data-[state=inactive]:hover:text-gray-700 data-[state=inactive]:hover:bg-gray-50"
            >
              <Store className="h-4 w-4 shrink-0" />
              <span className="break-words">{tr('tableManagement')}</span>
            </TabsTrigger>
            <TabsTrigger
              value="staff"
              className="flex min-w-0 flex-col items-center gap-1 text-xs font-medium flex-1 sm:flex-row sm:gap-2 sm:text-sm justify-center rounded-xl px-1 py-2 transition-all data-[state=active]:bg-brand-blue data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-brand-blue/20 data-[state=inactive]:text-gray-500 data-[state=inactive]:hover:text-gray-700 data-[state=inactive]:hover:bg-gray-50"
            >
              <Users className="h-4 w-4 shrink-0" />
              <span className="break-words">{tr('staffManagement')}</span>
            </TabsTrigger>
          </TabsList>

          {/* Menu Management */}
          <TabsContent value="menu">
            {restaurantId && (
              <>
                {restaurant && (
                  <DefaultLanguageSetting restaurantId={restaurantId} initialLocale={restaurant.default_locale ?? 'en'} />
                )}
                <SoldOutCard restaurantId={restaurantId} />
                <TodaysSpecialsCard restaurantId={restaurantId} />
                <MenuManagementTab restaurantId={restaurantId} />
              </>
            )}
          </TabsContent>

          {/* Table Management */}
          <TabsContent value="tables">
            {restaurantId && <TableManagementTab restaurantId={restaurantId} />}
          </TabsContent>

          {/* Staff Management */}
          <TabsContent value="staff">
            {restaurantId && <StaffManagementTab restaurantId={restaurantId} />}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
