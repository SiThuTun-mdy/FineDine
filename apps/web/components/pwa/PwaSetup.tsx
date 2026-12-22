'use client'

import { useEffect } from 'react'
// Imported for its side effect: starts listening for the install prompt on every page
import '@/lib/pwa/installPrompt'

export default function PwaSetup() {
    useEffect(() => {
        if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return

        navigator.serviceWorker.register('/sw.js').catch((error) => {
            console.error('Service worker registration failed', error)
        })
    }, [])

    return null
}
