import { storageFileName } from '../../apps/web/lib/storageFileName'
import { checkImage, uploadImage, IMAGE_MAX_MB } from '../../apps/web/lib/uploadImage'

const MB = 1024 * 1024

function fakeFile(type: string, size: number, name = 'photo.png'): File {
    return { type, size, name } as File
}

describe('storageFileName', () => {
    it('keeps a plain ASCII name', () => {
        expect(storageFileName('logo.png')).toBe('logo.png')
    })

    it('replaces spaces and brackets', () => {
        expect(storageFileName('test logo (1).PNG')).toBe('test-logo-1.png')
    })

    it('falls back to "image" for a Burmese name, keeping the extension', () => {
        expect(storageFileName('ပုံ.jpg')).toBe('image.jpg')
    })

    it('never keeps a slash or a parent folder', () => {
        const name = storageFileName('../../other-restaurant/evil.png')
        expect(name).not.toContain('/')
        expect(name).not.toContain('..')
    })

    it('handles a name with no extension or no name at all', () => {
        expect(storageFileName('README')).toBe('README')
        expect(storageFileName('')).toBe('image')
        expect(storageFileName('.png')).toBe('png')
    })

    it('limits the length', () => {
        expect(storageFileName(`${'a'.repeat(300)}.png`).length).toBeLessThanOrEqual(84)
    })
})

describe('checkImage', () => {
    it('accepts PNG, JPEG and WebP within the bucket limit', () => {
        expect(checkImage('restaurant-logos', fakeFile('image/png', 1 * MB))).toBeNull()
        expect(checkImage('restaurant-logos', fakeFile('image/jpeg', 5 * MB))).toBeNull()
        expect(checkImage('menu-images', fakeFile('image/webp', 10 * MB))).toBeNull()
    })

    it('refuses other types, including SVG and GIF', () => {
        expect(checkImage('restaurant-logos', fakeFile('image/svg+xml', 100))).toBe('type')
        expect(checkImage('menu-images', fakeFile('image/gif', 100))).toBe('type')
        expect(checkImage('menu-images', fakeFile('', 100))).toBe('type')
    })

    it('uses each bucket’s own size limit', () => {
        expect(IMAGE_MAX_MB).toEqual({ 'restaurant-logos': 5, 'menu-images': 10 })
        expect(checkImage('restaurant-logos', fakeFile('image/png', 6 * MB))).toBe('size')
        expect(checkImage('menu-images', fakeFile('image/png', 6 * MB))).toBeNull()
        expect(checkImage('menu-images', fakeFile('image/png', 11 * MB))).toBe('size')
    })
})

describe('uploadImage', () => {
    const realFetch = global.fetch
    afterEach(() => {
        global.fetch = realFetch
    })

    function respond(status: number, body: unknown) {
        global.fetch = jest.fn().mockResolvedValue(
            new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
        )
    }

    const file = new File([new Uint8Array([1])], 'a.png', { type: 'image/png' })

    it('returns the public URL from the { data } envelope', async () => {
        respond(200, { data: { publicUrl: 'http://x/storage/v1/object/public/menu-images/r/a.png' } })
        await expect(uploadImage('menu-images', 'r', file)).resolves.toEqual({
            ok: true,
            url: 'http://x/storage/v1/object/public/menu-images/r/a.png',
        })

        const [url, init] = (global.fetch as jest.Mock).mock.calls[0]
        expect(url).toBe('/api/uploads')
        const form = init.body as FormData
        expect(form.get('bucket')).toBe('menu-images')
        expect(form.get('restaurantId')).toBe('r')
    })

    it('passes on the server’s error message', async () => {
        respond(422, { error: { code: 'CONFLICT', message: 'The object exceeded the maximum allowed size' } })
        await expect(uploadImage('menu-images', 'r', file)).resolves.toEqual({
            ok: false,
            message: 'The object exceeded the maximum allowed size',
            status: 422,
        })
    })

    it('treats a 200 without a URL as a failure', async () => {
        respond(200, { publicUrl: 'top-level-is-not-the-shape' })
        await expect(uploadImage('restaurant-logos', 'r', file)).resolves.toEqual({
            ok: false,
            message: null,
            status: 200,
        })
    })

    it('reports a network failure with status 0', async () => {
        global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'))
        await expect(uploadImage('restaurant-logos', 'r', file)).resolves.toEqual({
            ok: false,
            message: null,
            status: 0,
        })
    })
})
