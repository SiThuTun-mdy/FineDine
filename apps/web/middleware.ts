import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { RESTAURANT_COOKIE, RESTAURANT_HEADER } from '@/i18n/cookie';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll().map(c => ({
            name: c.name,
            value: c.value,
          }));
        },
        setAll(cookiesToSet: { name: string; value: string; options?: Record<string, unknown> }[]) {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  // Refresh session and apply to response
  await supabase.auth.getSession();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Public routes that don't require authentication
  const publicRoutes = ['/login', '/auth', '/api/menu', '/qa-manual', '/user-manual', '/order', '/api/public', '/api/orders'];
  const isPublicRoute = publicRoutes.some((route) =>
    request.nextUrl.pathname.startsWith(route)
  );

  // Customer menu route (public)
  const isCustomerMenu = /^\/[a-f0-9-]+\/(\d+|takeaway)$/.test(request.nextUrl.pathname);
  const menuRestaurantId = isCustomerMenu ? request.nextUrl.pathname.split('/')[1] : null;
  let staffRestaurantId: string | null = null;

  if (!user && !isPublicRoute && !isCustomerMenu) {
    // No user, redirect to login
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }

  if (user) {
    // Get user profile to determine role
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role, restaurant_id')
      .eq('id', user.id)
      .maybeSingle();

    // Signed in but not (yet) staff, e.g. an invite waiting for approval: public pages only.
    // API routes check the role themselves.
    const hasNoRole = !profileError && (!profile || profile.role === 'customer');
    const { pathname: requested } = request.nextUrl;

    if (hasNoRole && !isPublicRoute && !isCustomerMenu && requested !== '/' && !requested.startsWith('/api/')) {
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      return NextResponse.redirect(url);
    }

    if (profile && !hasNoRole) {
      staffRestaurantId = profile.restaurant_id;
      const pathname = request.nextUrl.pathname;

      // Role-based routing
      const roleRoutes: Record<string, string> = {
        super_admin: '/super-admin',
        restaurant_owner: '/owner',
        manager: '/manager',
        kitchen_staff: '/kitchen',
        waiter: '/staff',
        cashier: '/cashier',
      };

      // Redirect to appropriate dashboard if on root or login
      if (pathname === '/' || pathname === '/login') {
        const redirectPath = roleRoutes[profile.role] || '/';
        const url = request.nextUrl.clone();
        url.pathname = redirectPath;
        return NextResponse.redirect(url);
      }

      // Check role-based access
      // /auth is included for all roles so staff can reach /auth/accept-invite
      const allowedRoutes: Record<string, string[]> = {
        super_admin: ['/super-admin', '/api/admin', '/auth', '/templates'],
        restaurant_owner: ['/owner', '/api/restaurants', '/auth'],
        manager: ['/manager', '/api/restaurants', '/auth'],
        kitchen_staff: ['/kitchen', '/api/orders', '/auth'],
        waiter: ['/staff', '/api/tables', '/auth'],
        cashier: ['/cashier', '/api/payments', '/auth'],
      };

      const allowed = allowedRoutes[profile.role] || [];
      const hasAccess = allowed.some((route) => pathname.startsWith(route));

      if (!hasAccess && !pathname.startsWith('/api/')) {
        // Redirect to appropriate dashboard
        const redirectPath = roleRoutes[profile.role] || '/';
        const url = request.nextUrl.clone();
        url.pathname = redirectPath;
        return NextResponse.redirect(url);
      }
    }
  }

  return withRestaurant(
    request,
    response,
    menuRestaurantId,
    menuRestaurantId ?? staffRestaurantId ?? request.cookies.get(RESTAURANT_COOKIE)?.value ?? null
  );
}

/** Tells the page whose default language applies, keeping any refreshed session cookies. */
function withRestaurant(
  request: NextRequest,
  response: NextResponse,
  menuRestaurantId: string | null,
  restaurantId: string | null
) {
  const headers = new Headers(request.headers);
  // Never trust a value sent by the browser
  headers.delete(RESTAURANT_HEADER);
  if (restaurantId) headers.set(RESTAURANT_HEADER, restaurantId);

  const next = NextResponse.next({ request: { headers } });
  response.cookies.getAll().forEach((cookie) => next.cookies.set(cookie));
  if (menuRestaurantId) {
    next.cookies.set(RESTAURANT_COOKIE, menuRestaurantId, { path: '/', sameSite: 'lax', maxAge: 60 * 60 * 24 });
  }

  return next;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest|sw\\.js|offline\\.html|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
