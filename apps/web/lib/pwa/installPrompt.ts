// Chrome fires `beforeinstallprompt` once per page load, often before the component
// showing the install button has mounted, so the event is held here.

export interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<unknown>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()

function setDeferredPrompt(event: BeforeInstallPromptEvent | null) {
    deferredPrompt = event
    listeners.forEach((listener) => listener())
}

if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', (event) => {
        // Suppresses Chrome's own banner, so customers are not prompted to install
        event.preventDefault()
        setDeferredPrompt(event as BeforeInstallPromptEvent)
    })
    window.addEventListener('appinstalled', () => setDeferredPrompt(null))
}

export function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
        listeners.delete(listener)
    }
}

export function canInstall() {
    return deferredPrompt !== null
}

export async function promptInstall() {
    const event = deferredPrompt
    if (!event) return

    // A prompt event can only be used once
    setDeferredPrompt(null)
    await event.prompt()
}
