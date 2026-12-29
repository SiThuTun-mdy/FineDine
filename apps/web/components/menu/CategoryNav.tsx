'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'

/** Category shortcuts that stay at the top and mark the section being read. */
export default function CategoryNav({ sections }: { sections: { id: string; name: string }[] }) {
    const t = useTranslations('menu')
    const bar = useRef<HTMLElement>(null)
    const [current, setCurrent] = useState<string | null>(null)
    const ids = sections.map((s) => s.id).join()

    useEffect(() => {
        const update = () => {
            const line = (bar.current?.offsetHeight ?? 0) + 8
            const passed = ids.split(',').filter((id) => {
                const top = document.getElementById(`category-${id}`)?.getBoundingClientRect().top
                return top !== undefined && top <= line
            })
            setCurrent(passed.at(-1) ?? ids.split(',')[0])
        }
        update()
        window.addEventListener('scroll', update, { passive: true })
        return () => window.removeEventListener('scroll', update)
    }, [ids])

    // Keep the marked shortcut in view without moving the page
    useEffect(() => {
        const nav = bar.current
        const chip = nav?.querySelector<HTMLElement>('[aria-current]')
        if (nav && chip) nav.scrollTo({ left: chip.offsetLeft - 16, behavior: 'smooth' })
    }, [current])

    return (
        <nav ref={bar} aria-label={t('categories')} className="sticky top-0 z-10 flex gap-2 overflow-x-auto border-b border-gray-100 bg-gray-50/95 px-4 py-2 backdrop-blur">
            {sections.map((section) => (
                <a
                    key={section.id}
                    href={`#category-${section.id}`}
                    aria-current={section.id === current ? 'true' : undefined}
                    className={cn(
                        'flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-medium transition-colors',
                        section.id === current
                            ? 'border-brand-blue bg-brand-blue text-white'
                            : 'border-gray-200 bg-white text-gray-600'
                    )}
                >
                    {section.name}
                </a>
            ))}
        </nav>
    )
}
