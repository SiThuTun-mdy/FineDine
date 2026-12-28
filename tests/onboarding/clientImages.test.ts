import { imageType } from '../../apps/web/lib/onboarding/clientImages'

jest.mock('@/lib/supabase/client', () => ({ createClient: jest.fn() }))

describe('imageType', () => {
    const bytes = (...values: (number | string)[]) =>
        new Uint8Array(values.flatMap((v) => (typeof v === 'string' ? Array.from(Buffer.from(v)) : [v])))

    it.each([
        ['jpg', bytes(0xff, 0xd8, 0xff, 0xe0)],
        ['png', bytes(0x89, 'PNG')],
        ['webp', bytes('RIFF', 0, 0, 0, 0, 'WEBP')],
        [null, bytes('<svg xmlns="http://www.w3.org/2000/svg"/>')],
        [null, bytes('GIF89a')],
    ])('reads %s from the content', (type, content) => {
        expect(imageType(content)).toBe(type)
    })
})
