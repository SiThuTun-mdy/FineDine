'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft, MailCheck } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { forgotPasswordSchema } from '@restaurant-qr/shared'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import { createClient } from '@/lib/supabase/client'
import { useServerMessage } from '@/lib/useServerMessage'

export default function ForgotPasswordPage() {
    const tr = useTranslations('app')
    const say = useServerMessage()
    const [email, setEmail] = useState('')
    const [sentTo, setSentTo] = useState<string | null>(null)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)

        const parsed = forgotPasswordSchema.safeParse({ email })
        if (!parsed.success) {
            setError(parsed.error.issues[0].message)
            return
        }

        setLoading(true)
        const supabase = createClient()
        // The email link opens /auth/confirm, which signs the person in and shows the reset page
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
            redirectTo: `${window.location.origin}/auth/confirm?next=/auth/reset-password`,
        })
        setLoading(false)

        // Supabase does not say whether the account exists, so the same screen shows either way
        if (resetError) {
            setError(resetError.message)
            return
        }
        setSentTo(parsed.data.email)
    }

    return (
        <div className="min-h-screen bg-sky-50 flex items-center justify-center">
            <div className="w-full max-w-md px-6">
                <div className="flex justify-end mb-4">
                    <LanguageSwitcher />
                </div>

                <div className="text-center mb-8">
                    <div className="inline-flex items-center justify-center mb-4">
                        <Image
                            src="/logo.png"
                            alt={tr('logoLabel')}
                            width={150}
                            height={150}
                            className="drop-shadow-[0_4px_24px_rgba(5,35,79,0.15)]"
                            priority
                        />
                    </div>
                    <h1 className="text-3xl font-bold text-gray-900 tracking-tight">{tr('forgotTitle')}</h1>
                    {!sentTo && <p className="text-gray-500 mt-2">{tr('forgotPrompt')}</p>}
                </div>

                <div className="bg-white border border-black/[0.06] rounded-2xl p-8 shadow-lg shadow-black/5">
                    {sentTo ? (
                        <div className="text-center space-y-4" role="status">
                            <MailCheck className="h-12 w-12 text-green-500 mx-auto" aria-hidden="true" />
                            <h2 className="text-xl font-semibold text-gray-900">{tr('resetLinkSent')}</h2>
                            <p className="text-gray-600 text-sm">{tr('resetLinkSentBody', { email: sentTo })}</p>
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                            {error && (
                                <div className="p-4 bg-red-50 border border-red-200 rounded-xl" role="alert">
                                    <p className="text-red-600 text-sm">{say(error)}</p>
                                </div>
                            )}

                            <div className="space-y-2">
                                <label htmlFor="email" className="text-gray-700 text-sm font-medium">
                                    {tr('email')}
                                </label>
                                <Input
                                    id="email"
                                    type="email"
                                    autoComplete="email"
                                    placeholder="name@example.com"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className="bg-gray-50 border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-brand-orange focus:ring-brand-orange/30 h-12"
                                    required
                                />
                            </div>

                            <Button
                                type="submit"
                                className="w-full bg-brand-orange hover:bg-brand-orange/90 text-white font-semibold h-12 rounded-xl"
                                disabled={loading}
                            >
                                {loading ? (
                                    <span className="flex items-center gap-2">
                                        <span className="h-5 w-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                        {tr('sendingResetLink')}
                                    </span>
                                ) : (
                                    tr('sendResetLink')
                                )}
                            </Button>
                        </form>
                    )}
                </div>

                <p className="text-center text-sm mt-6">
                    <Link href="/login" className="inline-flex min-h-11 items-center gap-1 px-2 text-brand-orange hover:underline">
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        {tr('backToLogin')}
                    </Link>
                </p>
            </div>
        </div>
    )
}
