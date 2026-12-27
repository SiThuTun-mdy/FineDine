'use client'

import { useState, type FormEvent } from 'react'
import { menuItemDetailsSchema, parseDecimalInput, type Category, type MenuItem, type MenuItemDetailsInput } from '@restaurant-qr/shared'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

interface Props {
    item: MenuItem
    categories: Category[]
    /** Returns an error message, or null when the change was saved. */
    onSave: (details: MenuItemDetailsInput) => Promise<string | null>
    onCancel: () => void
}

export default function EditMenuItemForm({ item, categories, onSave, onCancel }: Props) {
    const [name, setName] = useState(item.name)
    const [description, setDescription] = useState(item.description ?? '')
    const [price, setPrice] = useState(String(item.price))
    const [categoryId, setCategoryId] = useState(item.category_id)
    const [error, setError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault()
        const parsed = menuItemDetailsSchema.safeParse({
            name,
            description,
            price: parseDecimalInput(price) ?? 0,
            category_id: categoryId,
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
                    aria-label="Item name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={100}
                    disabled={saving}
                    autoFocus
                    className="flex-1"
                />
                <Input
                    aria-label="Price"
                    type="text"
                    inputMode="decimal"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    disabled={saving}
                    className="w-full sm:w-32"
                />
            </div>
            <Input
                aria-label="Description"
                placeholder="Description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={500}
                disabled={saving}
            />
            <select
                aria-label="Category"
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
                    {error}
                </p>
            )}
            <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
                    Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                    {saving ? 'Saving...' : 'Save'}
                </Button>
            </div>
        </form>
    )
}
