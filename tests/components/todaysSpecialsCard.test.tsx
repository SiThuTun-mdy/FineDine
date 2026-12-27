/**
 * @jest-environment jsdom
 */
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { renderWithIntl } from '../helpers/renderWithIntl'
import TodaysSpecialsCard from '../../apps/web/components/menu/TodaysSpecialsCard'
import { toLocalDate } from '../../apps/web/lib/todaysSpecials'

const today = toLocalDate(new Date())
const mockFetch = jest.fn()
const soup = { id: 'm1', name: 'Soup', is_available: true, special_date: null }

const respond = (data: unknown, ok = true) => ({ ok, json: async () => ({ data }) })
const soupButton = () => screen.findByRole('button', { name: "Today's special: Soup" })

describe('TodaysSpecialsCard', () => {
    beforeEach(() => {
        mockFetch.mockReset()
        global.fetch = mockFetch
    })

    afterEach(cleanup)

    it('marks a dish as today\'s special', async () => {
        mockFetch
            .mockResolvedValueOnce(respond([soup]))
            .mockResolvedValueOnce(respond({ success: true }))
            .mockResolvedValueOnce(respond([{ ...soup, special_date: today }]))
        renderWithIntl(<TodaysSpecialsCard restaurantId="r1" />)

        fireEvent.click(await soupButton())

        expect(await screen.findByText('1 selected')).toBeTruthy()
        expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({ special_date: today })
    })

    it('removes a current special', async () => {
        mockFetch.mockResolvedValue(respond([{ ...soup, special_date: today }]))
        renderWithIntl(<TodaysSpecialsCard restaurantId="r1" />)

        fireEvent.click(await soupButton())
        await screen.findByText('1 selected')

        expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({ special_date: null })
    })

    it('reports a failed update', async () => {
        mockFetch.mockResolvedValueOnce(respond([soup])).mockResolvedValueOnce(respond(null, false))
        renderWithIntl(<TodaysSpecialsCard restaurantId="r1" />)

        fireEvent.click(await soupButton())

        expect((await screen.findByRole('alert')).textContent).toBe('Failed to update Soup')
    })
})
