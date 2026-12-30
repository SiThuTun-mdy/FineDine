'use client'

import ErrorState from '@/components/states/ErrorState'
import { RowsSkeleton } from '@/components/states/Skeletons'
import { useLoad } from '@/hooks/useLoad'
import { fetchData as getData } from '@/lib/fetchData'
import { useState } from 'react'
import type { Table } from '@restaurant-qr/shared'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Trash2, Loader2, X, Plus, Armchair, Power } from 'lucide-react'
import { parseIntegerInput } from '@restaurant-qr/shared'
import { useTranslations } from 'next-intl'
import { useServerMessage } from '@/lib/useServerMessage'
import { useFormat } from '@/lib/useFormat'

interface Props {
    restaurantId: string
}

export default function TableManagementTab({ restaurantId }: Props) {
    const tr = useTranslations('app')
    const say = useServerMessage()
    const format = useFormat()
    const [tables, setTables] = useState<Table[]>([])
    const [newTableNumber, setNewTableNumber] = useState('')
    const [newTableCapacity, setNewTableCapacity] = useState('4')
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [successMessage, setSuccessMessage] = useState<string | null>(null)
    const [addingTable, setAddingTable] = useState(false)
    const [deletingTableId, setDeletingTableId] = useState<string | null>(null)
    const [switchingId, setSwitchingId] = useState<string | null>(null)
    const [deleteModalOpen, setDeleteModalOpen] = useState(false)
    const [tableToDelete, setTableToDelete] = useState<Table | null>(null)

    const fetchTables = async () => {
        setTables((await getData<Table[]>(`/api/tables?restaurant_id=${restaurantId}`)) ?? [])
    }

    const { status, reload, retry } = useLoad(fetchTables, [restaurantId])

    const parseError = async (res: Response): Promise<string> => {
        try {
            const body = await res.json()
            const message = body?.error?.message || body?.message || tr('requestFailed', { status: res.status })

            if (message.includes('unique constraint') || message.includes('duplicate key')) {
                return tr('tableExists')
            }
            if (message.includes('foreign key') || message.includes('sales history')) {
                return tr('tableHasData')
            }

            return message
        } catch {
            return tr('requestFailed', { status: res.status })
        }
    }

    const showSuccess = (message: string) => {
        setSuccessMessage(message)
        setTimeout(() => setSuccessMessage(null), 3000)
    }

    const handleAddTable = async () => {
        if (!newTableNumber) {
            setErrorMessage(tr('tableNumberRequired'))
            return
        }

        const tableNum = parseIntegerInput(newTableNumber)
        if (tableNum === null || tableNum <= 0) {
            setErrorMessage(tr('tableNumberPositive'))
            return
        }

        setAddingTable(true)
        setErrorMessage(null)

        const res = await fetch('/api/tables', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                restaurant_id: restaurantId,
                table_number: tableNum,
                capacity: parseIntegerInput(newTableCapacity) || 4,
            }),
        })

        if (!res.ok) {
            const errorMsg = await parseError(res)
            setErrorMessage(errorMsg)
            setAddingTable(false)
            return
        }

        setNewTableNumber('')
        setNewTableCapacity('4')
        setErrorMessage(null)
        await reload()
        setAddingTable(false)
        showSuccess(tr('tableAdded'))
    }

    const openDeleteModal = (table: Table) => {
        setTableToDelete(table)
        setDeleteModalOpen(true)
    }

    const handleDeleteTable = async () => {
        if (!tableToDelete) return

        setDeletingTableId(tableToDelete.id)
        setErrorMessage(null)
        setDeleteModalOpen(false)

        const res = await fetch(`/api/tables/${tableToDelete.id}`, {
            method: 'DELETE',
        })

        if (!res.ok) {
            const errorMsg = await parseError(res)
            setErrorMessage(errorMsg)
            setDeletingTableId(null)
            setTableToDelete(null)
            return
        }

        setErrorMessage(null)
        await reload()
        setDeletingTableId(null)
        setTableToDelete(null)
        showSuccess(tr('tableDeleted'))
    }

    const toggleActive = async (table: Table) => {
        setSwitchingId(table.id)
        setErrorMessage(null)

        const res = await fetch(`/api/tables/${table.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ is_active: !table.is_active }),
        })

        if (!res.ok) setErrorMessage(await parseError(res))
        else await reload()
        setSwitchingId(null)
    }

    const getStatusStyle = (status: string) => {
        switch (status) {
            case 'AVAILABLE':
                return 'bg-emerald-100 text-emerald-700'
            case 'OCCUPIED':
                return 'bg-red-100 text-red-700'
            case 'WAITING_PAYMENT':
                return 'bg-amber-100 text-amber-700'
            case 'CLEANING':
                return 'bg-blue-100 text-blue-700'
            default:
                return 'bg-gray-100 text-gray-700'
        }
    }

    if (status === 'loading') return <RowsSkeleton rows={4} />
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
                            className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center text-gray-400 hover:text-gray-600 transition-colors"
                        >
                            <X className="h-5 w-5" />
                        </button>
                        <div className="flex items-center justify-center h-12 w-12 rounded-full bg-red-100 text-red-600 mx-auto mb-4">
                            <Trash2 className="h-6 w-6" />
                        </div>
                        <h3 className="text-lg font-semibold text-center mb-2">{tr('deleteTable')}</h3>
                        <p className="text-gray-500 text-center mb-6">
                            {tr('deleteTableConfirm', { number: format.number(tableToDelete?.table_number ?? 0) })}
                        </p>
                        <div className="flex gap-3">
                            <Button variant="outline" onClick={() => setDeleteModalOpen(false)} className="flex-1">
                                {tr('cancel')}
                            </Button>
                            <Button variant="destructive" onClick={handleDeleteTable} className="flex-1">
                                {tr('delete')}
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            <Card className="border-gray-200 shadow-sm">
                <CardContent className="pt-6">
                    {/* Header */}
                    <div className="flex items-center gap-2 mb-4">
                        <div className="flex items-center justify-center h-8 w-8 rounded-lg bg-brand-blue/10 text-brand-blue">
                            <Armchair className="h-4 w-4" />
                        </div>
                        <h3 className="text-base font-semibold text-gray-900">{tr('tables')}</h3>
                        <span className="text-xs text-gray-400 ml-auto">{tr('totalCount', { count: format.number(tables.length) })}</span>
                    </div>

                    {errorMessage && (
                        <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm border border-red-100">
                            {say(errorMessage)}
                        </div>
                    )}

                    {successMessage && (
                        <div className="mb-4 p-3 bg-emerald-50 text-emerald-700 rounded-xl text-sm border border-emerald-100">
                            {say(successMessage)}
                        </div>
                    )}

                    {/* Add Table Form */}
                    <div className="flex flex-col sm:flex-row gap-3 mb-6">
                        <div className="flex gap-3">
                            <Input
                                type="text"
                                inputMode="numeric"
                                placeholder={tr('tableNo')}
                                value={newTableNumber}
                                onChange={(e) => setNewTableNumber(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && !addingTable && handleAddTable()}
                                className="w-24 sm:w-32 border-gray-200 focus:border-brand-blue focus:ring-brand-blue/20"
                                disabled={addingTable}
                            />
                            <Input
                                type="text"
                                inputMode="numeric"
                                placeholder={tr('seatsLabel')}
                                value={newTableCapacity}
                                onChange={(e) => setNewTableCapacity(e.target.value)}
                                className="w-20 sm:w-24 border-gray-200 focus:border-brand-blue focus:ring-brand-blue/20"
                                disabled={addingTable}
                            />
                        </div>
                        <Button
                            onClick={handleAddTable}
                            disabled={addingTable || !newTableNumber}
                            className="bg-brand-blue hover:bg-brand-blue/90 text-white"
                        >
                            {addingTable ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <Plus className="h-4 w-4" />
                            )}
                        </Button>
                    </div>

                    {/* Table Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                        {tables.map((table) => {
                            const statusColor = table.status === 'AVAILABLE'
                                ? 'border-t-emerald-500'
                                : table.status === 'OCCUPIED'
                                ? 'border-t-red-500'
                                : table.status === 'WAITING_PAYMENT'
                                ? 'border-t-amber-500'
                                : 'border-t-blue-500'

                            return (
                                <div
                                    key={table.id}
                                    className={`relative p-4 bg-white rounded-xl border border-gray-200 border-t-4 ${statusColor} hover:shadow-md transition-all group`}
                                >
                                    {(table.status === 'AVAILABLE' || !table.is_active) && (
                                        <button
                                            onClick={() => toggleActive(table)}
                                            disabled={switchingId === table.id}
                                            aria-pressed={!table.is_active}
                                            aria-label={tr(table.is_active ? 'switchTableOff' : 'switchTableOn', {
                                                number: format.number(table.table_number),
                                            })}
                                            className={`absolute top-1 left-1 z-10 flex h-11 w-11 items-center justify-center rounded-lg transition-all hover:bg-gray-100 ${table.is_active ? 'text-gray-400 hover:text-brand-blue' : 'text-brand-orange'}`}
                                        >
                                            {switchingId === table.id ? (
                                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            ) : (
                                                <Power className="h-3.5 w-3.5" />
                                            )}
                                        </button>
                                    )}
                                    {table.status === 'AVAILABLE' && (
                                        <button
                                            onClick={() => openDeleteModal(table)}
                                            disabled={deletingTableId === table.id}
                                            className="absolute top-1 right-1 flex h-11 w-11 items-center justify-center text-gray-400 hover:text-red-500 transition-all rounded-lg hover:bg-red-50"
                                        >
                                            {deletingTableId === table.id ? (
                                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            ) : (
                                                <Trash2 className="h-3.5 w-3.5" />
                                            )}
                                        </button>
                                    )}
                                    <div className={`text-center pt-7 ${table.is_active ? '' : 'opacity-60'}`}>
                                        <div className="flex items-center justify-center h-12 w-12 rounded-xl bg-gray-100 mx-auto mb-2">
                                            <span className="text-xl font-bold text-gray-900">{format.number(table.table_number)}</span>
                                        </div>
                                        {table.name && (
                                            <div className="text-xs font-medium text-gray-600 mb-1">
                                                {table.name}
                                            </div>
                                        )}
                                        <div className="flex items-center justify-center gap-1 text-xs text-gray-400 mb-3">
                                            <Armchair className="h-3 w-3" />
                                            {tr('seats', { count: format.number(table.capacity) })}
                                        </div>
                                        <span
                                            className={`inline-block text-xs px-3 py-1 rounded-full font-medium ${getStatusStyle(table.is_active ? table.status : '')}`}
                                        >
                                            {table.is_active ? table.status.replace('_', ' ') : tr('tableOff')}
                                        </span>
                                    </div>
                                </div>
                            )
                        })}
                        {tables.length === 0 && (
                            <div className="col-span-full text-center py-8">
                                <Armchair className="h-10 w-10 text-gray-300 mx-auto mb-2" />
                                <p className="text-sm text-gray-400">{tr('noTables')}</p>
                            </div>
                        )}
                    </div>
                </CardContent>
            </Card>
        </div>
    )
}
