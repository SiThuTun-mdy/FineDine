'use client'

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Translations } from '@restaurant-qr/shared'

interface Props {
    initialName: string
    initialBurmeseName?: string
    otherNames: string[]
    /** Returns an error message, or null when the change was saved. */
    onSave: (name: string, translations?: Translations) => Promise<string | null>
    onCancel: () => void
}

export default function EditCategoryForm({
    initialName,
    initialBurmeseName = '',
    otherNames,
    onSave,
    onCancel,
}: Props) {
    const [burmeseName, setBurmeseName] = useState(initialBurmeseName)
    const [name, setName] = useState(initialName)
    const [error, setError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault()
        const trimmed = name.trim()

        if (!trimmed) {
            setError('Category name is required')
            return
        }
        if (otherNames.some((other) => other.toLowerCase() === trimmed.toLowerCase())) {
            setError('A category with this name already exists')
            return
        }

        setSaving(true)
        // Only send translations when they changed, so an untouched one is left alone
        const failure = await (burmeseName === initialBurmeseName
            ? onSave(trimmed)
            : onSave(trimmed, { my: { name: burmeseName.trim() } }))
        if (failure) {
            setError(failure)
            setSaving(false)
        }
    }

    return (
        <form onSubmit={handleSubmit} className="w-full space-y-2">
            <div className="flex gap-2">
                <Input
                    aria-label="Category name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={50}
                    disabled={saving}
                    autoFocus
                    className="flex-1"
                />
                <Button type="submit" disabled={saving}>
                    {saving ? 'Saving...' : 'Save'}
                </Button>
                <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
                    Cancel
                </Button>
            </div>
            <Input
                aria-label="Burmese category name"
                placeholder="Burmese name (မြန်မာ)"
                lang="my"
                value={burmeseName}
                onChange={(e) => setBurmeseName(e.target.value)}
                maxLength={100}
                disabled={saving}
            />
            {error && (
                <p role="alert" className="text-sm text-red-600">
                    {error}
                </p>
            )}
        </form>
    )
}
