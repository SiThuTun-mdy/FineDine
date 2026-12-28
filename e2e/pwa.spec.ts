import { test, expect } from '@playwright/test'

// Android fetches these while logged out, so the auth middleware must not redirect them

test('manifest and its icons are public', async ({ request }) => {
    const response = await request.get('/manifest.webmanifest', { maxRedirects: 0 })
    expect(response.status()).toBe(200)

    const manifest = await response.json()
    expect(manifest.display).toBe('standalone')

    for (const icon of manifest.icons) {
        const iconResponse = await request.get(icon.src, { maxRedirects: 0 })
        expect(iconResponse.status()).toBe(200)
    }
})

test('service worker and offline page are public', async ({ request }) => {
    for (const path of ['/sw.js', '/offline.html']) {
        const response = await request.get(path, { maxRedirects: 0 })
        expect(response.status()).toBe(200)
    }
})
