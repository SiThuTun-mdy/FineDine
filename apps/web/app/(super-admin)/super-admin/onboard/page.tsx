'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import type { OnboardingIssue, Restaurant } from '@restaurant-qr/shared'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { uploadPicture } from '@/lib/onboarding/clientImages'
import type { Preview } from '@/lib/onboarding/importRestaurant'
import type { InvitationStatus } from '@/lib/onboarding/invitations'
import { useServerMessage } from '@/lib/useServerMessage'

interface PendingInvite {
    email: string
    send_status: string | null
    import_id: string
}

const TEMPLATE = '/templates/restaurant-onboarding-template.xlsx'
const inputClass = 'block w-full rounded-md border border-input bg-background px-3 py-2 text-sm'

/** A value in a CSV cell. A leading =, +, - or @ is escaped so spreadsheets do not run it. */
const csvCell = (value: string) => `"${(/^[=+\-@]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`

export default function OnboardPage() {
    const tr = useTranslations('onboarding')
    const say = useServerMessage()

    const [restaurants, setRestaurants] = useState<Restaurant[]>([])
    const [restaurantId, setRestaurantId] = useState('')
    const [file, setFile] = useState<File | null>(null)
    const [images, setImages] = useState<File[]>([])
    const [preview, setPreview] = useState<Preview | null>(null)
    const [done, setDone] = useState<{ importId: string; invitations: InvitationStatus[] } | null>(null)
    const [pending, setPending] = useState<PendingInvite[]>([])
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')

    useEffect(() => {
        fetch('/api/restaurants')
            .then((response) => response.json())
            .then(({ data }) => setRestaurants(data ?? []))
            .catch(() => setRestaurants([]))
    }, [])

    const loadPending = useCallback(async (id: string) => {
        if (!id) return setPending([])
        const response = await fetch(`/api/admin/onboarding/imports?restaurantId=${id}`)
        setPending(response.ok ? (await response.json()).data : [])
    }, [])

    useEffect(() => {
        loadPending(restaurantId)
    }, [restaurantId, loadPending, done])

    /** Anything the admin changes makes the last check out of date. */
    const reset = () => {
        setPreview(null)
        setDone(null)
        setError('')
    }

    const formData = () => {
        const form = new FormData()
        form.set('file', file!)
        if (restaurantId) form.set('restaurantId', restaurantId)
        form.set('images', JSON.stringify(images.map((i) => ({ name: i.name, size: i.size }))))
        return form
    }

    const check = async () => {
        reset()
        setBusy(true)
        try {
            const response = await fetch('/api/admin/onboarding/preview', { method: 'POST', body: formData() })
            const body = await response.json()
            if (!response.ok) setError(body.error.message)
            else setPreview(body.data)
        } catch {
            setError('Failed to check the file')
        } finally {
            setBusy(false)
        }
    }

    const confirm = async () => {
        if (!preview) return
        setBusy(true)
        setError('')
        try {
            const byName = new Map(images.map((i) => [i.name.toLowerCase(), i]))
            const wanted = [
                ...(preview.pictures.logo ? [['restaurant-logos', preview.pictures.logo] as const] : []),
                ...preview.pictures.menu.map((name) => ['menu-images', name] as const),
            ]
            const uploaded: { name: string; path: string }[] = []
            for (const [bucket, name] of wanted) {
                const picture = byName.get(name.toLowerCase())
                const path = picture && (await uploadPicture(bucket, preview.restaurantId, picture))
                if (!path) return setError(tr('pictureFailed', { name }))
                uploaded.push({ name, path })
            }

            const form = formData()
            form.set('sha256', preview.sha256)
            form.set('newRestaurantId', preview.restaurantId)
            form.set('uploaded', JSON.stringify(uploaded))

            const response = await fetch('/api/admin/onboarding/commit', { method: 'POST', body: form })
            const body = await response.json()
            if (response.ok) {
                setDone(body.data)
                setPreview(null)
            } else if (body.error.details) {
                setPreview({ ...preview, errors: body.error.details })
            } else {
                setError(body.error.message)
            }
        } catch {
            setError('Failed to import the file')
        } finally {
            setBusy(false)
        }
    }

    const resend = async (importId: string) => {
        setBusy(true)
        setError('')
        const response = await fetch(`/api/admin/onboarding/${importId}/resend`, { method: 'POST' })
        if (!response.ok) setError('Failed to send invite')
        else {
            const results: InvitationStatus[] = (await response.json()).data.invitations
            setDone((current) =>
                current && {
                    ...current,
                    invitations: current.invitations.map((i) => results.find((r) => r.email === i.email) ?? i),
                }
            )
        }
        await loadPending(restaurantId)
        setBusy(false)
    }

    const describe = (issue: OnboardingIssue) =>
        [
            issue.sheet,
            issue.row && tr('row', { row: String(issue.row) }),
            issue.column,
            tr(`issues.${issue.code}`),
            issue.value,
        ]
            .filter(Boolean)
            .join(' · ')

    const downloadErrors = () => {
        const rows = preview!.errors.map((e) =>
            [e.sheet ?? '', String(e.row ?? ''), e.column ?? '', tr(`issues.${e.code}`), e.value ?? ''].map(csvCell).join(',')
        )
        // The byte order mark lets Excel read the Burmese text
        const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv' }))
        const link = document.createElement('a')
        link.href = url
        link.download = 'errors.csv'
        link.click()
        URL.revokeObjectURL(url)
    }

    const canConfirm =
        preview !== null && preview.errors.length === 0 && (preview.mode === 'create' || preview.changes.length > 0)
    const resendId = done?.importId ?? pending[0]?.import_id

    return (
        <div className="min-h-screen bg-gray-50 pb-12">
            <div className="max-w-3xl mx-auto px-4 pt-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                    <h1 className="text-xl font-bold text-brand-blue">{tr('title')}</h1>
                    <Link href="/super-admin" className="text-sm underline">
                        {tr('back')}
                    </Link>
                </div>

                <Card>
                    <CardContent className="space-y-4 pt-6">
                        <label className="block text-sm font-medium">
                            {tr('restaurant')}
                            <select
                                id="restaurant"
                                className={inputClass}
                                value={restaurantId}
                                onChange={(e) => {
                                    setRestaurantId(e.target.value)
                                    reset()
                                }}
                            >
                                <option value="">{tr('newRestaurant')}</option>
                                {restaurants.map((r) => (
                                    <option key={r.id} value={r.id}>
                                        {r.name}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <p className="text-sm">
                            <a
                                className="underline text-brand-blue"
                                href={restaurantId ? `/api/admin/onboarding/export/${restaurantId}` : TEMPLATE}
                                download
                            >
                                {restaurantId ? tr('downloadCurrent') : tr('downloadTemplate')}
                            </a>
                        </p>

                        <label className="block text-sm font-medium">
                            {tr('workbook')}
                            <input
                                id="workbook"
                                type="file"
                                accept=".xlsx"
                                className={inputClass}
                                onChange={(e) => {
                                    setFile(e.target.files?.[0] ?? null)
                                    reset()
                                }}
                            />
                        </label>

                        <label className="block text-sm font-medium">
                            {tr('pictures')}
                            <input
                                id="pictures"
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                multiple
                                className={inputClass}
                                onChange={(e) => {
                                    setImages(Array.from(e.target.files ?? []))
                                    reset()
                                }}
                            />
                        </label>

                        <Button onClick={check} disabled={!file || busy}>
                            {busy ? tr('working') : tr('check')}
                        </Button>
                        {error && <p className="text-sm text-red-600">{say(error)}</p>}
                    </CardContent>
                </Card>

                {preview && (
                    <Card>
                        <CardHeader>
                            <CardTitle>{preview.errors.length ? tr('errorsTitle') : tr('previewTitle')}</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3 text-sm">
                            {preview.errors.length > 0 && (
                                <>
                                    <ul id="errors" className="list-disc pl-5 text-red-600">
                                        {preview.errors.slice(0, 100).map((e, i) => (
                                            <li key={i}>{describe(e)}</li>
                                        ))}
                                    </ul>
                                    <Button variant="outline" size="sm" onClick={downloadErrors}>
                                        {tr('downloadErrors')}
                                    </Button>
                                </>
                            )}
                            {preview.warnings.length > 0 && (
                                <ul id="warnings" className="list-disc pl-5 text-amber-700">
                                    {preview.warnings.map((w, i) => (
                                        <li key={i}>{describe(w)}</li>
                                    ))}
                                </ul>
                            )}
                            {preview.errors.length === 0 && preview.changes.length === 0 && <p>{tr('noChanges')}</p>}
                            {preview.errors.length === 0 && preview.changes.length > 0 && (
                                <ul id="changes" className="max-h-96 overflow-auto divide-y">
                                    {preview.changes.map((change, i) => (
                                        <li key={i} className="py-1">
                                            <span className="font-medium">
                                                {change.action === 'add' ? tr('add') : tr('change')} · {change.sheet} ·{' '}
                                                {change.label}
                                            </span>
                                            {change.action === 'change' &&
                                                change.fields.map((f) => (
                                                    <div key={f.field} className="pl-4 text-gray-600">
                                                        {f.field}: {f.from || '—'} → {f.to || '—'}
                                                    </div>
                                                ))}
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {preview.errors.length === 0 && (
                                <>
                                    {preview.mode === 'create' && <p className="text-gray-600">{tr('offlineNote')}</p>}
                                    <Button id="confirm" onClick={confirm} disabled={!canConfirm || busy}>
                                        {busy ? tr('working') : tr('confirm')}
                                    </Button>
                                </>
                            )}
                        </CardContent>
                    </Card>
                )}

                {(done || pending.length > 0) && (
                    <Card>
                        <CardHeader>
                            <CardTitle>{done ? tr('imported') : tr('pendingInvitations')}</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3 text-sm">
                            <ul id="invitations" className="divide-y">
                                {(done
                                    ? done.invitations
                                    : pending.map((p) => ({ email: p.email, status: p.send_status ?? 'failed' }))
                                ).map((i) => (
                                    <li key={i.email} className="flex justify-between gap-3 py-1">
                                        <span className="break-all">{i.email}</span>
                                        <span className={i.status === 'sent' ? 'text-emerald-700' : 'text-red-600'}>
                                            {i.status === 'sent' ? tr('sent') : tr('notSent')}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                            {resendId && (
                                <Button variant="outline" size="sm" disabled={busy} onClick={() => resend(resendId)}>
                                    {tr('resend')}
                                </Button>
                            )}
                        </CardContent>
                    </Card>
                )}
            </div>
        </div>
    )
}
