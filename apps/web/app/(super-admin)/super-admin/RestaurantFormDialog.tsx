'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { Restaurant } from '@restaurant-qr/shared'
import { useTranslations } from 'next-intl'
import { useServerMessage } from '@/lib/useServerMessage'
import { IMAGE_ACCEPT, IMAGE_MAX_MB, checkImage, uploadImage } from '@/lib/uploadImage'

interface RestaurantFormDialogProps {
    mode: 'create' | 'edit'
    restaurant?: Restaurant
    onSaved: () => void
    onClose: () => void
}

export default function RestaurantFormDialog({
    mode,
    restaurant,
    onSaved,
    onClose,
}: RestaurantFormDialogProps) {
    const tr = useTranslations('app')
    const say = useServerMessage()
    const [name, setName] = useState(restaurant?.name ?? '')
    const [description, setDescription] = useState(restaurant?.description ?? '')
    const [phone, setPhone] = useState(restaurant?.phone ?? '')
    const [email, setEmail] = useState(restaurant?.email ?? '')
    const [address, setAddress] = useState(restaurant?.address ?? '')
    const [taxRate, setTaxRate] = useState(restaurant?.tax_rate?.toString() ?? '0')
    const [logoFile, setLogoFile] = useState<File | null>(null)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)

    /** Uploads the chosen logo and saves it on the restaurant; returns the error, if any. */
    const saveLogo = async (file: File, restaurantId: string): Promise<string | null> => {
        const upload = await uploadImage('restaurant-logos', restaurantId, file)
        if (!upload.ok) return upload.message ?? tr('uploadFailed', { status: upload.status })

        const response = await fetch(`/api/restaurants/${restaurantId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ logo_url: upload.url }),
        })
        if (response.ok) return null

        const body = await response.json().catch(() => null)
        return body?.error?.message ?? tr('uploadFailed', { status: response.status })
    }

    const chooseLogo = (file: File | null) => {
        const problem = file ? checkImage('restaurant-logos', file) : null
        if (problem) {
            setErrorMessage(problem === 'type'
                ? tr('imageTypes')
                : tr('fileTooLarge', { size: IMAGE_MAX_MB['restaurant-logos'] }))
            setLogoFile(null)
            return
        }
        setErrorMessage(null)
        setLogoFile(file)
    }

    const save = async () => {
        setSaving(true)

        if (mode === 'edit' && !restaurant) {
            setErrorMessage(tr('noRestaurantSelected'))
            setSaving(false)
            return
        }

        const url =
            mode === 'create'
                ? '/api/restaurants'
                : `/api/restaurants/${restaurant!.id}`

        const method = mode === 'create' ? 'POST' : 'PUT'

        // The tax rate may be typed with Myanmar digits
        const westernRate = taxRate.replace(/[၀-၉]/g, (digit) => String(digit.charCodeAt(0) - '၀'.charCodeAt(0)))
        const body = { name, description, phone, email, address, tax_rate: Number(westernRate) }

        const response = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        })

        if (!response.ok) {
            try {
                const { error } = await response.json()
                setErrorMessage(error?.message ?? tr('saveRestaurantFailed'))
            } catch {
                setErrorMessage(tr('saveRestaurantFailed'))
            }
            setSaving(false)
            return
        }

        // Upload logo if selected (edit mode only). Keep the dialog open on failure.
        if (mode === 'edit' && logoFile && restaurant) {
            const logoError = await saveLogo(logoFile, restaurant.id)
            if (logoError) {
                setErrorMessage(logoError)
                setSaving(false)
                return
            }
        }

        setSaving(false)
        onSaved()
    }

    return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <Card className="w-full max-w-md max-h-[90vh] overflow-y-auto">
                <CardHeader>
                    <CardTitle>
                        {mode === 'create' ? tr('addRestaurant') : tr('editRestaurant')}
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    {errorMessage && (
                        <div
                            className="p-3 text-sm text-red-600 bg-red-50 rounded-md"
                            role="alert"
                        >
                            {say(errorMessage)}
                        </div>
                    )}
                    <div>
                        <label htmlFor="restaurant-name" className="text-sm font-medium">
                            {tr('nameStar')}
                        </label>
                        <Input
                            id="restaurant-name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                        />
                    </div>
                    <div>
                        <label htmlFor="restaurant-description" className="text-sm font-medium">
                            Description
                        </label>
                        <Input
                            id="restaurant-description"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                        />
                    </div>
                    <div>
                        <label htmlFor="restaurant-phone" className="text-sm font-medium">
                            {tr('phone')}
                        </label>
                        <Input
                            id="restaurant-phone"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                        />
                    </div>
                    <div>
                        <label htmlFor="restaurant-email" className="text-sm font-medium">
                            Email
                        </label>
                        <Input
                            id="restaurant-email"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                        />
                    </div>
                    <div>
                        <label htmlFor="restaurant-address" className="text-sm font-medium">
                            {tr('address')}
                        </label>
                        <Input
                            id="restaurant-address"
                            value={address}
                            onChange={(e) => setAddress(e.target.value)}
                        />
                    </div>
                    <div>
                        <label htmlFor="restaurant-tax-rate" className="text-sm font-medium">
                            {tr('taxRateRange')}
                        </label>
                        <Input
                            id="restaurant-tax-rate"
                            type="text"
                            inputMode="decimal"
                            value={taxRate}
                            onChange={(e) => setTaxRate(e.target.value)}
                        />
                    </div>
                    {mode === 'edit' && (
                        <div>
                            <label htmlFor="restaurant-logo" className="text-sm font-medium">
                                {tr('logo')}
                            </label>
                            <Input
                                id="restaurant-logo"
                                type="file"
                                accept={IMAGE_ACCEPT}
                                onChange={(e) => {
                                    const file = e.target.files?.[0] ?? null
                                    chooseLogo(file)
                                    // A refused file must not stay selected
                                    if (file && checkImage('restaurant-logos', file)) e.target.value = ''
                                }}
                            />
                            {restaurant?.logo_url && (
                                <p className="text-xs text-muted-foreground mt-1">
                                    {tr('logoCurrent')}
                                </p>
                            )}
                        </div>
                    )}
                    <div className="flex gap-2 justify-end pt-2">
                        <Button
                            variant="outline"
                            onClick={onClose}
                            disabled={saving}
                        >
                            Cancel
                        </Button>
                        <Button
                            onClick={save}
                            disabled={saving || !name}
                        >
                            {saving ? 'Saving...' : 'Save'}
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </div>
    )
}
