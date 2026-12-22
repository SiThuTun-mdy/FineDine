import {
    ArrowRight,
    BarChart3,
    BookOpen,
    ChefHat,
    CreditCard,
    KeyRound,
    LogIn,
    Smartphone,
    Store,
    Users,
    Workflow,
} from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import type { ReactNode } from 'react'

export const metadata = {
    title: 'User Manual — Fine Dine',
    description: 'Step-by-step user manual for every staff role at Trattoria Demo1',
}

// Screenshot file name (in /public/user-manual) → intrinsic [width, height].
const shots = {
    'login-1-page': [1280, 800],
    'login-2-filled': [1280, 800],
    'waiter-1-tables': [1280, 800],
    'waiter-2-qr': [1280, 800],
    'waiter-3-occupied': [1280, 800],
    'waiter-4-active-orders': [1280, 800],
    'waiter-5-waiting-payment': [1280, 800],
    'waiter-6-table-after-payment': [1280, 800],
    'waiter-7-completed': [1280, 800],
    'customer-1-menu': [780, 1688],
    'customer-2-cart': [780, 1688],
    'customer-3-confirmation': [780, 1688],
    'customer-4-ready': [780, 1688],
    'customer-5-paid': [780, 1688],
    'kitchen-1-new-order': [1280, 800],
    'kitchen-2-accepted': [1280, 800],
    'kitchen-3-cooking': [1280, 800],
    'kitchen-4-sent': [1280, 800],
    'cashier-1-pending': [1280, 800],
    'cashier-2-summary': [1280, 800],
    'cashier-3-after-payment': [1280, 864],
    'manager-1-dashboard': [1280, 864],
    'owner-1-menu': [1280, 1426],
    'owner-2-tables': [1280, 864],
    'owner-3-staff': [1280, 948],
} as const

type ShotName = keyof typeof shots

const PASSWORD = 'password'

const accounts = [
    { role: 'Restaurant Owner', email: 'restaurant_owner.demo1@demo.local', lands: '/owner' },
    { role: 'Manager', email: 'manager.demo1@demo.local', lands: '/manager' },
    { role: 'Kitchen Staff', email: 'kitchen_staff.demo1@demo.local', lands: '/kitchen' },
    { role: 'Waiter', email: 'waiter.demo1@demo.local', lands: '/staff' },
    { role: 'Cashier', email: 'cashier.demo1@demo.local', lands: '/cashier' },
]

function Shot({ name, caption, mobile = false }: { name: ShotName; caption: string; mobile?: boolean }) {
    const [width, height] = shots[name]
    return (
        <figure className={mobile ? 'w-full max-w-[260px]' : 'w-full'}>
            <a href={`/user-manual/${name}.webp`} target="_blank" rel="noopener noreferrer">
                <Image
                    src={`/user-manual/${name}.webp`}
                    alt={caption}
                    width={width}
                    height={height}
                    className="w-full h-auto rounded-lg border border-gray-200 shadow-sm hover:shadow-md transition-shadow"
                />
            </a>
            <figcaption className="text-xs text-gray-500 mt-2 leading-relaxed">{caption}</figcaption>
        </figure>
    )
}

function Section({ id, icon, title, children }: { id: string; icon: ReactNode; title: string; children: ReactNode }) {
    return (
        <section id={id} className="scroll-mt-6">
            <h2 className="flex items-center gap-2 text-xl font-bold text-brand-blue mb-4 pb-2 border-b border-gray-200">
                {icon}
                {title}
            </h2>
            <div className="space-y-6">{children}</div>
        </section>
    )
}

function RoleCard({
    id,
    icon,
    role,
    summary,
    actions,
    children,
}: {
    id: string
    icon: ReactNode
    role: string
    summary: string
    actions: { name: string; how: string }[]
    children: ReactNode
}) {
    return (
        <div id={id} className="bg-white border border-gray-200 rounded-xl overflow-hidden scroll-mt-6">
            <div className="px-5 py-4 bg-brand-orange/10 border-b border-gray-200 flex items-center gap-3">
                <span className="flex items-center justify-center h-9 w-9 rounded-full bg-brand-blue text-white shrink-0">
                    {icon}
                </span>
                <div>
                    <h3 className="text-base font-bold text-gray-900">{role}</h3>
                    <p className="text-sm text-gray-600">{summary}</p>
                </div>
            </div>
            <div className="p-5 space-y-5">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-gray-500 border-b border-gray-100">
                            <th className="py-2 pr-4 font-medium w-1/3">Action</th>
                            <th className="py-2 font-medium">How</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {actions.map((a) => (
                            <tr key={a.name} className="align-top">
                                <td className="py-2 pr-4 font-medium text-gray-900">{a.name}</td>
                                <td className="py-2 text-gray-700">{a.how}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {children}
            </div>
        </div>
    )
}

function FlowStep({
    n,
    who,
    title,
    children,
    shotsRow,
}: {
    n: number
    who: string
    title: string
    children: ReactNode
    shotsRow: ReactNode
}) {
    return (
        <li className="relative pl-12">
            <span className="absolute left-0 top-0 flex items-center justify-center h-8 w-8 rounded-full bg-brand-blue text-white text-sm font-semibold">
                {n}
            </span>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-orange">{who}</p>
            <h3 className="text-base font-semibold text-gray-900 mb-1">{title}</h3>
            <div className="text-sm text-gray-700 mb-3 leading-relaxed">{children}</div>
            <div className="grid gap-4 sm:grid-cols-2 items-start justify-items-center">{shotsRow}</div>
        </li>
    )
}

const code = 'px-1 py-0.5 rounded bg-gray-100 font-mono text-[0.85em] text-brand-orange'

export default function UserManualPage() {
    return (
        <div className="min-h-screen bg-gray-50 pb-16">
            <div className="bg-brand-blue">
                <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
                    <div className="flex items-center gap-3">
                        <div className="flex items-center justify-center h-12 w-12 rounded-full bg-white/10 text-white shrink-0">
                            <BookOpen className="h-6 w-6" />
                        </div>
                        <div>
                            <h1 className="text-2xl sm:text-3xl font-bold text-white">User Manual</h1>
                            <p className="text-sm text-white/60 mt-0.5">
                                Trattoria Demo1 (Italian) — Owner, Manager, Kitchen Staff, Waiter and Cashier
                            </p>
                        </div>
                    </div>
                </div>
            </div>

            <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-8 space-y-12">
                {/* Contents */}
                <nav aria-label="Contents" className="bg-white border border-gray-200 rounded-xl p-5">
                    <p className="text-sm font-semibold text-gray-900 mb-2">Contents</p>
                    <ol className="text-sm text-brand-orange space-y-1 list-decimal list-inside">
                        <li><a href="#accounts" className="hover:underline">Demo accounts</a></li>
                        <li><a href="#login" className="hover:underline">Login</a></li>
                        <li>
                            <a href="#roles" className="hover:underline">User roles and actions</a>
                            <span className="text-gray-500">
                                {' '}— <a href="#role-waiter" className="hover:underline">Waiter</a>,{' '}
                                <a href="#role-kitchen" className="hover:underline">Kitchen Staff</a>,{' '}
                                <a href="#role-cashier" className="hover:underline">Cashier</a>,{' '}
                                <a href="#role-manager" className="hover:underline">Manager</a>,{' '}
                                <a href="#role-owner" className="hover:underline">Owner</a>
                            </span>
                        </li>
                        <li><a href="#workflow" className="hover:underline">Order workflow: Waiter → Kitchen → Cashier → Manager</a></li>
                    </ol>
                </nav>

                {/* Accounts */}
                <Section id="accounts" icon={<KeyRound className="h-5 w-5" />} title="Demo accounts — Trattoria Demo1">
                    <p className="text-sm text-gray-600">
                        Every account uses the password <code className={code}>{PASSWORD}</code>. After signing
                        in, each role is taken straight to its own dashboard.
                    </p>
                    <div className="bg-white border border-gray-200 rounded-xl overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-gray-50 text-left text-gray-500">
                                <tr>
                                    <th className="px-4 py-2 font-medium">Role</th>
                                    <th className="px-4 py-2 font-medium">Email</th>
                                    <th className="px-4 py-2 font-medium">Opens</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {accounts.map((a) => (
                                    <tr key={a.email}>
                                        <td className="px-4 py-2 font-medium text-gray-900">{a.role}</td>
                                        <td className="px-4 py-2 font-mono text-gray-600">{a.email}</td>
                                        <td className="px-4 py-2 font-mono text-gray-600">{a.lands}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Section>

                {/* 1. Login */}
                <Section id="login" icon={<LogIn className="h-5 w-5" />} title="1. Login">
                    <ol className="text-sm text-gray-700 space-y-1 list-decimal list-inside">
                        <li>Open <code className={code}>/login</code> (the home page redirects there).</li>
                        <li>Enter your staff email and password.</li>
                        <li>Press <strong>Sign in</strong>. You land on your role&apos;s dashboard automatically.</li>
                        <li>To sign out, open the name menu in the top-right corner.</li>
                    </ol>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Shot name="login-1-page" caption="The sign-in page." />
                        <Shot name="login-2-filled" caption="Signing in as the waiter (waiter.demo1@demo.local)." />
                    </div>
                    <p className="text-xs text-gray-500">
                        Customers never sign in — they scan the QR code on their table.
                    </p>
                </Section>

                {/* 2. Roles */}
                <Section id="roles" icon={<Users className="h-5 w-5" />} title="2. User roles and actions">
                    <RoleCard
                        id="role-waiter"
                        icon={<Users className="h-4 w-4" />}
                        role="Waiter — Staff Dashboard"
                        summary="Looks after tables and guests: hands out QR codes, follows orders, frees tables."
                        actions={[
                            { name: 'See table status', how: 'Tables tab. Colours: green AVAILABLE, blue OCCUPIED, amber WAITING PAYMENT, grey CLEANING.' },
                            { name: 'Show a table QR code', how: 'Show QR on a table card, then Download QR to print it.' },
                            { name: 'Follow orders', how: 'Active Orders, Waiting Payment and Completed tabs (counts update live).' },
                            { name: 'Mark a table for cleaning', how: 'Clean on the table card.' },
                            { name: 'Release a table', how: 'Release on an occupied table ends the guest session and frees the table.' },
                        ]}
                    >
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Shot name="waiter-1-tables" caption="Tables tab — all four tables available." />
                            <Shot name="waiter-2-qr" caption="QR code for Table 2, ready to download." />
                        </div>
                    </RoleCard>

                    <RoleCard
                        id="role-kitchen"
                        icon={<ChefHat className="h-4 w-4" />}
                        role="Kitchen Staff — Kitchen Dashboard"
                        summary="Receives new orders the moment they are placed and moves them to Ready."
                        actions={[
                            { name: 'Accept an order', how: 'Accept? on a PENDING order card.' },
                            { name: 'Start cooking', how: 'Cooking? on an ACCEPTED order.' },
                            { name: 'Mark as ready', how: 'Ready? on a PREPARING order. The card leaves the kitchen queue.' },
                            { name: 'Reject an order', how: 'Reject (for example, an item is out of stock).' },
                        ]}
                    >
                        <Shot name="kitchen-1-new-order" caption="A new order for Table 2 arrives as PENDING." />
                    </RoleCard>

                    <RoleCard
                        id="role-cashier"
                        icon={<CreditCard className="h-4 w-4" />}
                        role="Cashier — Cashier Dashboard"
                        summary="Takes payment for finished orders and can refund a payment."
                        actions={[
                            { name: 'Open a bill', how: 'Click an order under Pending Payments.' },
                            { name: 'Apply a discount', how: 'Enter an amount in Discount ($); subtotal, tax and total update.' },
                            { name: 'Take payment', how: 'Cash, Card or Digital Wallet. The order is closed and the table freed.' },
                            { name: 'Refund', how: 'Refund next to a payment under Recent Payments (a reason is required).' },
                        ]}
                    >
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Shot name="cashier-1-pending" caption="Pending Payments and Recent Payments." />
                            <Shot name="cashier-2-summary" caption="Payment summary with discount, tax and payment methods." />
                        </div>
                    </RoleCard>

                    <RoleCard
                        id="role-manager"
                        icon={<BarChart3 className="h-4 w-4" />}
                        role="Manager — Manager Dashboard"
                        summary="Watches today's performance across the restaurant."
                        actions={[
                            { name: 'Check today’s numbers', how: 'Total Orders, Completed, Active, Revenue and Avg Order tiles.' },
                            { name: 'Review orders', how: 'Today’s Orders lists every order with its status and payment status.' },
                        ]}
                    >
                        <Shot name="manager-1-dashboard" caption="Manager dashboard after the day's orders were paid." />
                    </RoleCard>

                    <RoleCard
                        id="role-owner"
                        icon={<Store className="h-4 w-4" />}
                        role="Restaurant Owner — Owner Dashboard"
                        summary="Sets up the restaurant: menu, tables, staff and logo."
                        actions={[
                            { name: 'Manage categories', how: 'Menu Management → type a name and press +; bin icon deletes.' },
                            { name: 'Manage menu items', how: 'Menu Management → name, price, category, +. Toggle Available; upload a photo.' },
                            { name: 'Manage tables', how: 'Table Management → table number and seats, then +. Delete with the bin icon.' },
                            { name: 'Manage staff', how: 'Staff Management → email + role, Invite. Remove staff with the bin icon.' },
                            { name: 'Upload a logo', how: 'Image button in the top-right of the banner (PNG, JPG or WebP, max 5 MB).' },
                        ]}
                    >
                        <div className="grid gap-4 sm:grid-cols-3">
                            <Shot name="owner-1-menu" caption="Menu Management — categories and items." />
                            <Shot name="owner-2-tables" caption="Table Management — the four tables." />
                            <Shot name="owner-3-staff" caption="Staff Management — the five team members." />
                        </div>
                    </RoleCard>
                </Section>

                {/* 3. Workflow */}
                <Section id="workflow" icon={<Workflow className="h-5 w-5" />} title="3. Order workflow — Waiter → Kitchen Staff → Cashier → Manager">
                    <p className="text-sm text-gray-600">
                        One real order followed from start to finish at Table 2 (Terrazza 2). Status changes appear
                        on every screen in real time — no refresh needed.
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                        {['PENDING', 'ACCEPTED', 'PREPARING', 'READY', 'PAID / COMPLETED'].map((s, i, all) => (
                            <span key={s} className="flex items-center gap-2">
                                <span className="px-2 py-1 rounded-full bg-white border border-gray-200 text-brand-blue">{s}</span>
                                {i < all.length - 1 && <ArrowRight className="h-3 w-3 text-gray-400" />}
                            </span>
                        ))}
                    </div>

                    <ol className="space-y-10">
                        <FlowStep
                            n={1}
                            who="Waiter"
                            title="Seat the guests and give them the table QR code"
                            shotsRow={<Shot name="waiter-2-qr" caption="Show QR → Table 2." />}
                        >
                            Sign in as <code className={code}>waiter.demo1@demo.local</code>, open the Tables tab and
                            press <strong>Show QR</strong> on Table 2. Guests scan it with their phone camera.
                        </FlowStep>

                        <FlowStep
                            n={2}
                            who="Customer (phone)"
                            title="Browse the menu and place the order"
                            shotsRow={
                                <>
                                    <Shot mobile name="customer-1-menu" caption="Menu for Trattoria Demo1, Table 2." />
                                    <Shot mobile name="customer-2-cart" caption="Items added — the cart bar shows the total." />
                                    <Shot mobile name="customer-3-confirmation" caption="Order confirmed — status PENDING." />
                                </>
                            }
                        >
                            The guest taps <strong>Add</strong> on each dish (quantity and special instructions can be
                            changed on the card), then <strong>Place Order</strong>. The confirmation page tracks the
                            order live.
                        </FlowStep>

                        <FlowStep
                            n={3}
                            who="Waiter"
                            title="See the table become occupied"
                            shotsRow={
                                <>
                                    <Shot name="waiter-3-occupied" caption="Table 2 is now OCCUPIED." />
                                    <Shot name="waiter-4-active-orders" caption="Active Orders — the new order is PENDING." />
                                </>
                            }
                        >
                            Table 2 turns blue (OCCUPIED) and the order appears under <strong>Active Orders</strong>.
                        </FlowStep>

                        <FlowStep
                            n={4}
                            who="Kitchen Staff"
                            title="Accept, cook and mark the order ready"
                            shotsRow={
                                <>
                                    <Shot name="kitchen-1-new-order" caption="PENDING → press Accept?" />
                                    <Shot name="kitchen-2-accepted" caption="ACCEPTED → press Cooking?" />
                                    <Shot name="kitchen-3-cooking" caption="PREPARING → press Ready?" />
                                    <Shot name="kitchen-4-sent" caption="READY — the order leaves the kitchen queue." />
                                </>
                            }
                        >
                            Sign in as <code className={code}>kitchen_staff.demo1@demo.local</code>. Press{' '}
                            <strong>Accept?</strong>, then <strong>Cooking?</strong>, then <strong>Ready?</strong>.
                            States cannot be skipped.
                        </FlowStep>

                        <FlowStep
                            n={5}
                            who="Customer & Waiter"
                            title="Food is ready — the bill is due"
                            shotsRow={
                                <>
                                    <Shot mobile name="customer-4-ready" caption="The guest's phone shows READY." />
                                    <Shot name="waiter-5-waiting-payment" caption="Waiter — order under Waiting Payment." />
                                </>
                            }
                        >
                            The guest&apos;s phone updates to <strong>READY</strong>; the waiter serves the food and sees
                            the order under <strong>Waiting Payment</strong>.
                        </FlowStep>

                        <FlowStep
                            n={6}
                            who="Cashier"
                            title="Take payment"
                            shotsRow={
                                <>
                                    <Shot name="cashier-1-pending" caption="Table 2 under Pending Payments." />
                                    <Shot name="cashier-2-summary" caption="Payment summary — choose Cash, Card or Digital Wallet." />
                                    <Shot name="cashier-3-after-payment" caption="Paid — the payment moves to Recent Payments." />
                                </>
                            }
                        >
                            Sign in as <code className={code}>cashier.demo1@demo.local</code>, click Table 2, add a
                            discount if needed and press <strong>Cash</strong> (or Card / Digital Wallet).
                        </FlowStep>

                        <FlowStep
                            n={7}
                            who="Customer & Waiter"
                            title="Order closed, table free again"
                            shotsRow={
                                <>
                                    <Shot mobile name="customer-5-paid" caption="The guest's order shows COMPLETED." />
                                    <Shot name="waiter-6-table-after-payment" caption="Table 2 is AVAILABLE again." />
                                    <Shot name="waiter-7-completed" caption="Completed tab." />
                                </>
                            }
                        >
                            The order is COMPLETED and Table 2 returns to AVAILABLE for the next guests (use{' '}
                            <strong>Clean</strong> first if the table needs clearing).
                        </FlowStep>

                        <FlowStep
                            n={8}
                            who="Manager"
                            title="Review the day"
                            shotsRow={<Shot name="manager-1-dashboard" caption="The paid order counts toward today's totals." />}
                        >
                            Sign in as <code className={code}>manager.demo1@demo.local</code>. The completed order
                            appears in <strong>Today&apos;s Orders</strong> as COMPLETED / PAID and is included in the
                            revenue tiles.
                        </FlowStep>
                    </ol>
                </Section>

                <div className="flex flex-wrap gap-4 pt-2 text-sm font-medium">
                    <Link href="/login" className="inline-flex items-center gap-1.5 text-brand-orange hover:underline">
                        Go to sign in <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link href="/qa-manual" className="inline-flex items-center gap-1.5 text-brand-orange hover:underline">
                        <Smartphone className="h-4 w-4" /> QA test manual
                    </Link>
                </div>
            </div>
        </div>
    )
}
