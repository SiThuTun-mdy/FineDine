import { fetchData } from '../../apps/web/lib/fetchData'

describe('fetchData', () => {
    const respondWith = (status: number, body: object) => {
        jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status }))
    }

    afterEach(() => jest.restoreAllMocks())

    it('returns the data of a successful response', async () => {
        respondWith(200, { data: [1, 2] })
        await expect(fetchData<number[]>('/api/things')).resolves.toEqual([1, 2])
    })

    it('throws when the request failed, so it is never read as an empty list', async () => {
        respondWith(500, { error: { message: 'down' } })
        await expect(fetchData('/api/things')).rejects.toThrow('500')
    })
})
