'use client'

import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react'

export type LoadStatus = 'loading' | 'error' | 'ready'

/**
 * Tracks a load so that "not loaded yet" and "failed" can never be read as "empty".
 *
 * `load` must throw when the data did not arrive. `reload` is the background refresh: it keeps
 * what is on screen, and only marks it stale if it fails. `retry` starts over.
 */
export function useLoad(load: () => Promise<void>, deps: DependencyList = []) {
    const loader = useRef(load)
    loader.current = load

    const [status, setStatus] = useState<LoadStatus>('loading')
    const [stale, setStale] = useState(false)

    const reload = useCallback(async () => {
        try {
            await loader.current()
            setStatus('ready')
            setStale(false)
        } catch (error) {
            console.error('Load failed', error)
            setStatus((current) => (current === 'ready' ? current : 'error'))
            setStale(true)
        }
    }, [])

    const retry = useCallback(() => {
        setStatus('loading')
        return reload()
    }, [reload])

    useEffect(() => {
        retry()
        // The caller lists what should start the load again
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, deps)

    return { status, stale: stale && status === 'ready', reload, retry }
}
