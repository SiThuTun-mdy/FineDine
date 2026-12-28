'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CheckCircle, Loader2, XCircle } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { resetPasswordSchema } from '@restaurant-qr/shared'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import { createClient } from '@/lib/supabase/client'
import { useServerMessage } from '@/lib/useServerMessage'

type PageState = 'checking' | 'invalid' | 'form' | 'done'

const inputClass =
    'bg-gray-50 border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-brand-orange focus:ring-brand-orange/30 h-12'

export default function ResetPasswordPage() {
    const tr = useTranslations('app')
    const say = useServerMessage()
    const router = useRouter()
    const [pageState, setPageState] = useState<PageState>('checking')
    const [password, setPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    // /auth/confirm signs the person in from the email link before sending them here
    // (read from window.location, as useSearchParams() would need a Suspense boundary to build)
    useEffect(() => {
        if (new URLSearchParams(window.location.search).get('error')) {
            setPageState('invalid')
            return
        }
        createClient()
            .auth.getUser()
            .then(({ data, error: userError }) => setPageState(data.user && !userError ? 'form' : 'invalid'))
    }, [])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)

        const parsed = resetPasswordSchema.safeParse({ password, confirm_password: confirmPassword })
        if (!parsed.success) {
            setError(parsed.error.issues[0].message)
            return
        }

        setLoading(true)
        const supabase = createClient()
        const { error: updateError } = await supabase.auth.updateUser({ password: parsed.data.password })

        if (updateError) {
            setLoading(false)
            setError(updateError.message)
            return
        }

        // End every session, including any opened by whoever knew the old password
        await supabase.auth.signOut({ scope: 'global' })
        setLoading(false)
        setPageState('done')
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
                    <h1 className="text-3xl font-bold text-gray-900 tracking-tight">{tr('resetTitle')}</h1>
                    {pageState === 'form' && <p className="text-gray-500 mt-2">{tr('resetPrompt')}</p>}
                </div>

                <div className="bg-white border border-black/[0.06] rounded-2xl p-8 shadow-lg shadow-black/5">
                    {pageState === 'checking' && (
                        <p className="flex items-center justify-center gap-2 text-gray-500" role="status">
                            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                            {tr('checkingLink')}
                        </p>
                    )}

                    {pageState === 'invalid' && (
                        <div className="text-center space-y-4" role="alert">
                            <XCircle className="h-12 w-12 text-red-500 mx-auto" aria-hidden="true" />
                            <p className="text-gray-700">{tr('resetLinkInvalid')}</p>
                            <Button
                                className="w-full bg-brand-orange hover:bg-brand-orange/90 text-white font-semibold h-12 rounded-xl"
                                onClick={() => router.push('/auth/forgot-password')}
                            >
                                {tr('requestNewLink')}
                            </Button>
                        </div>
                    )}

                    {pageState === 'done' && (
                        <div className="text-center space-y-4" role="status">
                            <CheckCircle className="h-12 w-12 text-green-500 mx-auto" aria-hidden="true" />
                            <h2 className="text-xl font-semibold text-gray-900">{tr('passwordUpdated')}</h2>
                            <p className="text-gray-600 text-sm">{tr('passwordUpdatedBody')}</p>
                            <Button
                                className="w-full bg-green-600 hover:bg-green-700 text-white font-semibold h-12 rounded-xl"
                                onClick={() => router.push('/login')}
                            >
                                {tr('goToLogin')}
                            </Button>
                        </div>
                    )}

                    {pageState === 'form' && (
                        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                            {error && (
                                <div className="p-4 bg-red-50 border border-red-200 rounded-xl" role="alert">
                                    <p className="text-red-600 text-sm">{say(error)}</p>
                                </div>
                            )}

                            <div className="space-y-2">
                                <label htmlFor="password" className="text-gray-700 text-sm font-medium">
                                    {tr('newPassword')}
                                </label>
                                <Input
                                    id="password"
                                    type="password"
                                    autoComplete="new-password"
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className={inputClass}
                                    aria-describedby="password-rules"
                                    required
                                />
                                <p id="password-rules" className="text-xs text-gray-500">
                                    {tr('passwordRules')}
                                </p>
                            </div>

                            <div className="space-y-2">
                                <label htmlFor="confirm-password" className="text-gray-700 text-sm font-medium">
                                    {tr('confirmPassword')}
                                </label>
                                <Input
                                    id="confirm-password"
                                    type="password"
                                    autoComplete="new-password"
                                    placeholder={tr('confirmPasswordHint')}
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    className={inputClass}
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
                                        {tr('savingPassword')}
                                    </span>
                                ) : (
                                    tr('savePassword')
                                )}
                            </Button>
                        </form>
                    )}
                </div>

                <p className="text-center text-sm mt-6">
                    <Link href="/login" className="text-brand-orange hover:underline">
                        {tr('backToLogin')}
                    </Link>
                </p>
            </div>
        </div>
    )
}
