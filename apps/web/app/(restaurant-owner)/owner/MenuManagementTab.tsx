'use client'

import ErrorState from '@/components/states/ErrorState'
import { RowsSkeleton } from '@/components/states/Skeletons'
import { useLoad } from '@/hooks/useLoad'
import { fetchData as getData } from '@/lib/fetchData'
import { useEffect, useState } from 'react'
import type { Category, MenuItem, MenuItemDetailsInput } from '@restaurant-qr/shared'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Trash2, Loader2, X, Plus, UtensilsCrossed, Tag, ImagePlus, ChevronDown, Pencil } from 'lucide-react'
import Image from 'next/image'
import EditCategoryForm from './EditCategoryForm'
import EditMenuItemForm from './EditMenuItemForm'
import { useFormat } from '@/lib/useFormat'
import { MAX_ITEM_PRICE, parseDecimalInput } from '@restaurant-qr/shared'
import type { Translations } from '@restaurant-qr/shared'
import { useTranslations } from 'next-intl'
import { useServerMessage } from '@/lib/useServerMessage'
import { IMAGE_ACCEPT, IMAGE_MAX_MB, checkImage, uploadImage } from '@/lib/uploadImage'

interface Props {
    restaurantId: string
}

export default function MenuManagementTab({ restaurantId }: Props) {
    const tr = useTranslations('app')
    const say = useServerMessage()
    const format = useFormat()
    const [categories, setCategories] = useState<Category[]>([])
    const [items, setItems] = useState<MenuItem[]>([])
    const [newCategoryName, setNewCategoryName] = useState('')
    const [newItemName, setNewItemName] = useState('')
    const [newItemPrice, setNewItemPrice] = useState('')
    const [newItemCategoryId, setNewItemCategoryId] = useState('')
    const [categoryError, setCategoryError] = useState<string | null>(null)
    const [categorySuccess, setCategorySuccess] = useState<string | null>(null)
    const [itemError, setItemError] = useState<string | null>(null)
    const [itemSuccess, setItemSuccess] = useState<string | null>(null)
    const [uploadingItemId, setUploadingItemId] = useState<string | null>(null)
    const [addingCategory, setAddingCategory] = useState(false)
    const [addingItem, setAddingItem] = useState(false)
    const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null)
    const [deletingItemId, setDeletingItemId] = useState<string | null>(null)
    const [deleteModalOpen, setDeleteModalOpen] = useState(false)
    const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null)
    const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null)
    const [editingItemId, setEditingItemId] = useState<string | null>(null)

    const fetchMenu = async () => {
        const [categoryData, itemData] = await Promise.all([
            getData<Category[]>(`/api/categories?restaurant_id=${restaurantId}`),
            getData<MenuItem[]>(`/api/menu-items?restaurant_id=${restaurantId}`),
        ])

        setCategories((categoryData ?? []).map((cat, index) => ({ ...cat, sort_order: cat.sort_order ?? index })))
        setItems(itemData ?? [])
    }

    const { status, reload, retry } = useLoad(fetchMenu, [restaurantId])

    const parseError = async (res: Response): Promise<string> => {
        try {
            const body = await res.json()
            return body?.error?.message || body?.message || tr('requestFailed', { status: res.status })
        } catch {
            return tr('requestFailed', { status: res.status })
        }
    }

    const showCategoryError = (message: string) => {
        setCategoryError(message)
        setTimeout(() => setCategoryError(null), 5000)
    }

    const showCategorySuccess = (message: string) => {
        setCategorySuccess(message)
        setTimeout(() => setCategorySuccess(null), 5000)
    }

    const showItemError = (message: string) => {
        setItemError(message)
        setTimeout(() => setItemError(null), 5000)
    }

    const showItemSuccess = (message: string) => {
        setItemSuccess(message)
        setTimeout(() => setItemSuccess(null), 5000)
    }

    /** Saves an edit and returns the error message to show, if any. */
    const saveChanges = async (url: string, changes: object): Promise<string | null> => {
        const res = await fetch(url, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(changes),
        })

        if (!res.ok) return parseError(res)

        await reload()
        return null
    }

    /** The Burmese name, or a note that it is still missing, so staff can check the menu. */
    const burmeseStatus = (translations?: Translations) =>
        translations?.my?.name ? (
            <span lang="my" className="break-words text-xs text-gray-500">{translations.my.name}</span>
        ) : (
            <span className="text-xs text-amber-600 shrink-0">{tr('noBurmeseName')}</span>
        )

    const handleEditCategory = async (categoryId: string, name: string, translations?: Translations) => {
        const failure = await saveChanges(`/api/categories/${categoryId}`, { name, translations })
        if (!failure) {
            setEditingCategoryId(null)
            showCategorySuccess(tr('categoryUpdated'))
        }
        return failure
    }

    const handleEditItem = async (itemId: string, details: MenuItemDetailsInput) => {
        const failure = await saveChanges(`/api/menu-items/${itemId}`, details)
        if (!failure) {
            setEditingItemId(null)
            showItemSuccess(tr('itemUpdated'))
        }
        return failure
    }

    const handleAddCategory = async () => {
        if (!newCategoryName.trim()) {
            showCategoryError(tr('categoryNameRequired'))
            return
        }

        if (categories.some(c => c.name.toLowerCase() === newCategoryName.trim().toLowerCase())) {
            showCategoryError(tr('categoryExists'))
            return
        }

        if (newCategoryName.trim().length > 50) {
            showCategoryError(tr('categoryNameTooLong'))
            return
        }

        setAddingCategory(true)
        setCategoryError(null)

        const res = await fetch('/api/categories', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                restaurant_id: restaurantId,
                name: newCategoryName.trim(),
                sort_order: categories.length,
            }),
        })

        if (!res.ok) {
            const errorMsg = await parseError(res)
            showCategoryError(errorMsg)
            setAddingCategory(false)
            return
        }

        setNewCategoryName('')
        setCategoryError(null)
        await reload()
        setAddingCategory(false)
        showCategorySuccess(tr('categoryAdded'))
    }

    const openDeleteModal = (category: Category) => {
        setCategoryToDelete(category)
        setDeleteModalOpen(true)
    }

    const handleDeleteCategory = async () => {
        if (!categoryToDelete) return

        setDeletingCategoryId(categoryToDelete.id)
        setCategoryError(null)
        setDeleteModalOpen(false)

        const res = await fetch(`/api/categories/${categoryToDelete.id}`, {
            method: 'DELETE',
        })

        if (!res.ok) {
            const errorMsg = await parseError(res)
            showCategoryError(errorMsg)
            setDeletingCategoryId(null)
            setCategoryToDelete(null)
            return
        }

        setCategoryError(null)
        await reload()
        setDeletingCategoryId(null)
        setCategoryToDelete(null)
        showCategorySuccess(tr('categoryDeleted'))
    }

    const handleAddItem = async () => {
        if (!newItemName.trim()) {
            showItemError(tr('itemNameRequired'))
            return
        }
        if (newItemName.trim().length > 100) {
            showItemError(tr('itemNameTooLong'))
            return
        }
        const price = parseDecimalInput(newItemPrice)
        if (price === null || price <= 0) {
            showItemError(tr('pricePositive'))
            return
        }
        if (price > MAX_ITEM_PRICE) {
            showItemError(tr('priceTooHigh'))
            return
        }
        if (!newItemCategoryId) {
            showItemError(tr('selectCategoryError'))
            return
        }

        setAddingItem(true)
        setItemError(null)

        const res = await fetch('/api/menu-items', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                restaurant_id: restaurantId,
                name: newItemName.trim(),
                price: price,
                category_id: newItemCategoryId,
                sort_order: items.length,
            }),
        })

        if (!res.ok) {
            const errorMsg = await parseError(res)
            showItemError(errorMsg)
            setAddingItem(false)
            return
        }

        setNewItemName('')
        setNewItemPrice('')
        setNewItemCategoryId('')
        setItemError(null)
        await reload()
        setAddingItem(false)
        showItemSuccess(tr('itemAdded'))
    }

    const handleToggleAvailability = async (item: MenuItem) => {
        const res = await fetch(`/api/menu-items/${item.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ is_available: !item.is_available }),
        })

        if (!res.ok) {
            const errorMsg = await parseError(res)
            showItemError(errorMsg)
            return
        }

        setItemError(null)
        reload()
        showItemSuccess(tr(item.is_available ? 'markedUnavailable' : 'markedAvailable'))
    }

    const handleDeleteItem = async (itemId: string) => {
        setDeletingItemId(itemId)
        setItemError(null)

        const res = await fetch(`/api/menu-items/${itemId}`, {
            method: 'DELETE',
        })

        if (!res.ok) {
            const errorMsg = await parseError(res)
            showItemError(errorMsg)
            setDeletingItemId(null)
            return
        }

        setItemError(null)
        await reload()
        setDeletingItemId(null)
        showItemSuccess(tr('itemDeleted'))
    }

    const uploadItemImage = async (itemId: string, file: File) => {
        const problem = checkImage('menu-images', file)
        if (problem) {
            showItemError(problem === 'type'
                ? tr('imageTypes')
                : tr('fileTooLarge', { size: IMAGE_MAX_MB['menu-images'] }))
            return
        }

        setUploadingItemId(itemId)

        const upload = await uploadImage('menu-images', restaurantId, file)
        if (!upload.ok) {
            showItemError(upload.message ?? tr('uploadFailed', { status: upload.status }))
            setUploadingItemId(null)
            return
        }
        const publicUrl = upload.url

        const updateResponse = await fetch(`/api/menu-items/${itemId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image_url: publicUrl }),
        })

        if (!updateResponse.ok) {
            const errorMsg = await parseError(updateResponse)
            showItemError(errorMsg)
            setUploadingItemId(null)
            return
        }

        setItemError(null)
        setUploadingItemId(null)
        reload()
        showItemSuccess(tr('imageUploaded'))
    }

    if (status === 'loading') return <RowsSkeleton rows={5} />
    if (status === 'error') return <ErrorState onRetry={retry} />

    return (
        <div className="space-y-6">
            {/* Delete Confirmation Modal */}
            {deleteModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center">
                    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setDeleteModalOpen(false)} />
                    <div className="relative bg-white rounded-2xl shadow-2xl p-6 max-w-md w-11/12 mx-4">
                        <button
                            onClick={() => setDeleteModalOpen(false)}
                            className="absolute flex h-11 w-11 items-center justify-center right-2 top-2 text-gray-400 hover:text-gray-600 transition-colors"
                        >
                            <X className="h-5 w-5" />
                        </button>
                        <div className="flex items-center justify-center h-12 w-12 rounded-full bg-red-100 text-red-600 mx-auto mb-4">
                            <Trash2 className="h-6 w-6" />
                        </div>
                        <h3 className="text-lg font-semibold text-center mb-2">{tr('deleteCategory')}</h3>
                        <p className="text-gray-500 text-center mb-6">
                            {tr('deleteCategoryConfirm', { name: categoryToDelete?.name ?? '' })}
                        </p>
                        <div className="flex gap-3">
                            <Button variant="outline" onClick={() => setDeleteModalOpen(false)} className="flex-1">
                                {tr('cancel')}
                            </Button>
                            <Button variant="destructive" onClick={handleDeleteCategory} className="flex-1">
                                {tr('delete')}
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* Categories Section */}
            <Card className="border-gray-200 shadow-sm">
                <CardContent className="pt-6">
                    <div className="flex items-center gap-2 mb-4">
                        <div className="flex items-center justify-center h-8 w-8 rounded-lg bg-brand-blue/10 text-brand-blue">
                            <Tag className="h-4 w-4" />
                        </div>
                        <h3 className="text-base font-semibold text-gray-900">{tr('categories')}</h3>
                        <span className="text-xs text-gray-400 ml-auto">{tr('totalCount', { count: format.number(categories.length) })}</span>
                    </div>

                    {categoryError && (
                        <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm border border-red-100">
                            {say(categoryError)}
                        </div>
                    )}
                    {categorySuccess && (
                        <div className="mb-4 p-3 bg-emerald-50 text-emerald-700 rounded-xl text-sm border border-emerald-100">
                            {say(categorySuccess)}
                        </div>
                    )}

                    <div className="flex gap-2 mb-4">
                        <Input
                            placeholder={tr('newCategoryName')}
                            value={newCategoryName}
                            onChange={(e) => setNewCategoryName(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && !addingCategory && handleAddCategory()}
                            disabled={addingCategory}
                            maxLength={50}
                            className="flex-1 border-gray-200 focus:border-brand-blue focus:ring-brand-blue/20"
                        />
                        <Button
                            onClick={handleAddCategory}
                            disabled={addingCategory || !newCategoryName.trim()}
                            className="bg-brand-blue hover:bg-brand-blue/90 text-white"
                        >
                            {addingCategory ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <Plus className="h-4 w-4" />
                            )}
                        </Button>
                    </div>

                    <div className="space-y-2 max-h-48 overflow-y-auto">
                        {categories.map((cat) =>
                            editingCategoryId === cat.id ? (
                                <div key={cat.id} className="p-3 bg-gray-50 rounded-xl">
                                    <EditCategoryForm
                                        initialName={cat.name}
                                        initialBurmeseName={cat.translations?.my?.name}
                                        otherNames={categories.filter((c) => c.id !== cat.id).map((c) => c.name)}
                                        onSave={(name, translations) => handleEditCategory(cat.id, name, translations)}
                                        onCancel={() => setEditingCategoryId(null)}
                                    />
                                </div>
                            ) : (
                            <div
                                key={cat.id}
                                className="flex items-center justify-between p-3 bg-gray-50 rounded-xl hover:bg-gray-100 transition-colors group"
                            >
                                <div className="flex min-w-0 flex-wrap items-center gap-x-3">
                                    <div className="h-2 w-2 rounded-full bg-brand-orange" />
                                    <span className="text-sm font-medium text-gray-700">{cat.name}</span>
                                    {burmeseStatus(cat.translations)}
                                </div>
                                <div className="flex items-center gap-1">
                                <button
                                    onClick={() => setEditingCategoryId(cat.id)}
                                    aria-label={tr('editCategoryLabel', { name: cat.name })}
                                    className="flex h-11 w-11 shrink-0 items-center justify-center text-gray-400 hover:text-brand-blue transition-all rounded-lg hover:bg-brand-blue/5"
                                >
                                    <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                    onClick={() => openDeleteModal(cat)}
                                    disabled={deletingCategoryId === cat.id}
                                    className="flex h-11 w-11 shrink-0 items-center justify-center text-gray-400 hover:text-red-500 transition-all rounded-lg hover:bg-red-50"
                                >
                                    {deletingCategoryId === cat.id ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                        <Trash2 className="h-4 w-4" />
                                    )}
                                </button>
                                </div>
                            </div>
                            )
                        )}
                        {categories.length === 0 && (
                            <p className="text-sm text-gray-400 text-center py-4">{tr('noCategories')}</p>
                        )}
                    </div>
                </CardContent>
            </Card>

            {/* Menu Items Section */}
            <Card className="border-gray-200 shadow-sm">
                <CardContent className="pt-6">
                    <div className="flex items-center gap-2 mb-4">
                        <div className="flex items-center justify-center h-8 w-8 rounded-lg bg-brand-orange/10 text-brand-orange">
                            <UtensilsCrossed className="h-4 w-4" />
                        </div>
                        <h3 className="text-base font-semibold text-gray-900">{tr('menuItems')}</h3>
                        <span className="text-xs text-gray-400 ml-auto">{tr('totalCount', { count: format.number(items.length) })}</span>
                    </div>

                    {itemError && (
                        <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm border border-red-100">
                            {say(itemError)}
                        </div>
                    )}
                    {itemSuccess && (
                        <div className="mb-4 p-3 bg-emerald-50 text-emerald-700 rounded-xl text-sm border border-emerald-100">
                            {say(itemSuccess)}
                        </div>
                    )}

                    <div className="space-y-3 mb-4">
                        <div className="flex flex-col sm:flex-row gap-3">
                            <Input
                                placeholder={tr('itemName')}
                                value={newItemName}
                                onChange={(e) => setNewItemName(e.target.value)}
                                className="flex-1 min-w-[150px] border-gray-200 focus:border-brand-blue focus:ring-brand-blue/20"
                                maxLength={100}
                                disabled={addingItem}
                            />
                            <Input
                                type="text"
                                inputMode="decimal"
                                placeholder={tr('price')}
                                value={newItemPrice}
                                onChange={(e) => setNewItemPrice(e.target.value)}
                                className="w-full sm:w-32 border-gray-200 focus:border-brand-blue focus:ring-brand-blue/20"
                                disabled={addingItem}
                            />
                        </div>
                        <div className="flex gap-3">
                            <div className="relative flex-1 group">
                                <Tag className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 group-focus-within:text-brand-blue transition-colors pointer-events-none" />
                                <select
                                    value={newItemCategoryId}
                                    onChange={(e) => setNewItemCategoryId(e.target.value)}
                                    className={`flex h-11 w-full rounded-xl border bg-white pl-9 pr-10 py-2 text-sm appearance-none cursor-pointer transition-all outline-none ${
                                        newItemCategoryId
                                            ? 'border-brand-blue/30 text-gray-900 font-medium'
                                            : 'border-gray-200 text-gray-500'
                                    } hover:border-gray-300 focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/10`}
                                    disabled={addingItem}
                                >
                                    <option value="">{tr('selectCategory')}</option>
                                    {categories.map((cat) => (
                                        <option key={cat.id} value={cat.id}>
                                            {cat.name}
                                        </option>
                                    ))}
                                </select>
                                <ChevronDown className={`absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 pointer-events-none transition-colors ${
                                    newItemCategoryId ? 'text-brand-blue' : 'text-gray-400'
                                }`} />
                            </div>
                            <Button
                                onClick={handleAddItem}
                                disabled={addingItem || !newItemName.trim() || !newItemPrice || !newItemCategoryId}
                                className="bg-brand-blue hover:bg-brand-blue/90 text-white"
                            >
                                {addingItem ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                    <Plus className="h-4 w-4" />
                                )}
                            </Button>
                        </div>
                    </div>

                    <div className="space-y-3 max-h-96 overflow-y-auto">
                        {items.map((item) =>
                            editingItemId === item.id ? (
                                <div key={item.id} className="p-3 bg-gray-50 rounded-xl">
                                    <EditMenuItemForm
                                        item={item}
                                        categories={categories}
                                        onSave={(details) => handleEditItem(item.id, details)}
                                        onCancel={() => setEditingItemId(null)}
                                    />
                                </div>
                            ) : (
                            <div
                                key={item.id}
                                className="flex flex-wrap items-center gap-3 p-3 bg-gray-50 rounded-xl hover:bg-gray-100 transition-colors group"
                            >
                                {item.image_url ? (
                                    <Image
                                        src={item.image_url}
                                        alt={item.name}
                                        width={40}
                                        height={40}
                                        className="rounded-lg object-cover shrink-0"
                                    />
                                ) : (
                                    <div className="h-10 w-10 rounded-lg bg-gray-200 flex items-center justify-center shrink-0">
                                        <UtensilsCrossed className="h-4 w-4 text-gray-400" />
                                    </div>
                                )}
                                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
                                    <span className="break-words font-medium text-gray-900">{item.name}</span>
                                    {burmeseStatus(item.translations)}
                                    <span className="text-sm font-semibold text-brand-blue shrink-0">{format.money(item.price)}</span>
                                </div>
                                <div className="ml-auto flex shrink-0 items-center gap-1">
                                    <button
                                        onClick={() => handleToggleAvailability(item)}
                                        className={`min-h-11 text-xs font-medium px-3 py-1.5 rounded-lg transition-all ${
                                            item.is_available
                                                ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                                                : 'bg-red-100 text-red-700 hover:bg-red-200'
                                        }`}
                                    >
                                        {item.is_available ? tr('available') : tr('unavailable')}
                                    </button>
                                    <button
                                        onClick={() => setEditingItemId(item.id)}
                                        aria-label={tr('editItemLabel', { name: item.name })}
                                        className="flex h-11 w-11 shrink-0 items-center justify-center text-gray-400 hover:text-brand-blue transition-colors rounded-lg hover:bg-brand-blue/5"
                                    >
                                        <Pencil className="h-4 w-4" />
                                    </button>
                                    <label className="inline-flex">
                                        <input
                                            type="file"
                                            accept={IMAGE_ACCEPT}
                                            className="hidden"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0]
                                                // Clear it so the same file can be picked again after an error
                                                e.target.value = ''
                                                if (file) uploadItemImage(item.id, file)
                                            }}
                                            disabled={uploadingItemId === item.id}
                                        />
                                        <span className={`flex h-11 w-11 shrink-0 items-center justify-center text-gray-400 hover:text-brand-orange transition-colors rounded-lg hover:bg-brand-orange/5 cursor-pointer ${uploadingItemId === item.id ? 'opacity-50 cursor-not-allowed' : ''}`}>
                                            {uploadingItemId === item.id ? (
                                                <Loader2 className="h-4 w-4 animate-spin" />
                                            ) : (
                                                <ImagePlus className="h-4 w-4" />
                                            )}
                                        </span>
                                    </label>
                                    <button
                                        onClick={() => handleDeleteItem(item.id)}
                                        disabled={deletingItemId === item.id}
                                        className="flex h-11 w-11 shrink-0 items-center justify-center text-gray-400 hover:text-red-500 transition-colors rounded-lg hover:bg-red-50"
                                    >
                                        {deletingItemId === item.id ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                            <Trash2 className="h-4 w-4" />
                                        )}
                                    </button>
                                </div>
                            </div>
                            )
                        )}
                        {items.length === 0 && (
                            <p className="text-sm text-gray-400 text-center py-4">{tr('noMenuItems')}</p>
                        )}
                    </div>
                </CardContent>
            </Card>
        </div>
    )
}
