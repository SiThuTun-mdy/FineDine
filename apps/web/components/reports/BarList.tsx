export interface Bar {
    key: string
    label: string
    detail?: string
    value: string
    /** Sets the bar's length against the largest in the list */
    size: number
}

/** Every figure is written out, so the bars only help the eye and are hidden from screen readers. */
export default function BarList({ bars, empty }: { bars: Bar[]; empty: string }) {
    if (bars.length === 0) return <p className="text-sm text-gray-500">{empty}</p>

    const largest = Math.max(...bars.map((bar) => bar.size), 0)

    return (
        <ul className="space-y-3">
            {bars.map((bar) => (
                <li key={bar.key}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="min-w-0 break-words text-sm font-medium">{bar.label}</span>
                        <span className="ml-auto whitespace-nowrap text-sm font-semibold text-gray-900">{bar.value}</span>
                    </div>
                    {bar.detail && <p className="text-xs text-gray-500">{bar.detail}</p>}
                    <div aria-hidden="true" className="mt-1 h-2 rounded-r bg-gray-100">
                        <div
                            className="h-2 rounded-r bg-brand-blue"
                            style={{ width: `${largest > 0 ? (bar.size / largest) * 100 : 0}%` }}
                        />
                    </div>
                </li>
            ))}
        </ul>
    )
}
