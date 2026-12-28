'use client'

import { useState, type FormEvent } from 'react'
import { menuItemDetailsSchema, parseDecimalInput, type Category, type MenuItem, type MenuItemDetailsInput } from '@restaurant-qr/shared'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslations } from 'next-intl'
import { useServerMessage } from '@/lib/useServerMessage'

interface Props {
    item: MenuItem
    categories: Category[]
    /** Returns an error message, or null when the change was saved. */
    onSave: (details: MenuItemDetailsInput) => Promise<string | null>
    onCancel: () => void
}

export default function EditMenuItemForm({ item, categories, onSave, onCancel }: Props) {
    const tr = useTranslations('app')
    const say = useServerMessage()
    const [name, setName] = useState(item.name)
    const [description, setDescription] = useState(item.description ?? '')
    const [price, setPrice] = useState(String(item.price))
    const [categoryId, setCategoryId] = useState(item.category_id)
    const initialBurmese = { name: item.translations?.my?.name ?? '', description: item.translations?.my?.description ?? '' }
    const [burmese, setBurmese] = useState(initialBurmese)
    const [error, setError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault()
        const parsed = menuItemDetailsSchema.safeParse({
            name,
            description,
            price: parseDecimalInput(price) ?? 0,
            category_id: categoryId,
            // Only send translations when they changed, so an untouched one is left alone
            ...((burmese.name !== initialBurmese.name || burmese.description !== initialBurmese.description) && {
                translations: { my: burmese },
            }),
        })

        if (!parsed.success) {
            setError(parsed.error.errors[0].message)
            return
        }

        setSaving(true)
        const failure = await onSave(parsed.data)
        if (failure) {
            setError(failure)
            setSaving(false)
        }
    }

    return (
        <form onSubmit={handleSubmit} noValidate className="w-full space-y-2">
            <div className="flex flex-col sm:flex-row gap-2">
                <Input
                    aria-label={tr('itemName')}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={100}
                    disabled={saving}
                    autoFocus
                    className="flex-1"
                />
                <Input
                    aria-label={tr('price')}
                    type="text"
                    inputMode="decimal"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    disabled={saving}
                    className="w-full sm:w-32"
                />
            </div>
            <Input
                aria-label={tr('description')}
                placeholder={tr('description')}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={500}
                disabled={saving}
            />
            <fieldset className="space-y-2 rounded-xl border border-gray-200 p-3">
                <legend className="px-1 text-xs text-gray-500">{tr('burmeseLegend')}</legend>
                <Input
                    aria-label={tr('burmeseItemName')}
                    placeholder={tr('burmeseNamePlaceholder')}
                    lang="my"
                    value={burmese.name}
                    onChange={(e) => setBurmese({ ...burmese, name: e.target.value })}
                    maxLength={200}
                    disabled={saving}
                />
                <Input
                    aria-label={tr('burmeseDescription')}
                    placeholder={tr('burmeseDescription')}
                    lang="my"
                    value={burmese.description}
                    onChange={(e) => setBurmese({ ...burmese, description: e.target.value })}
                    maxLength={1000}
                    disabled={saving}
                />
            </fieldset>
            <select
                aria-label={tr('category')}
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                disabled={saving}
                className="h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm"
            >
                {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                        {category.name}
                    </option>
                ))}
            </select>
            {error && (
                <p role="alert" className="text-sm text-red-600">
                    {say(error)}
                </p>
            )}
            <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
                    {tr('cancel')}
                </Button>
                <Button type="submit" disabled={saving}>
                    {saving ? tr('saving') : tr('save')}
                </Button>
            </div>
        </form>
    )
}
