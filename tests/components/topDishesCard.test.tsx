/**
 * @jest-environment jsdom
 */
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { renderWithIntl } from '../helpers/renderWithIntl'
import TopDishesCard from '../../apps/web/app/(manager)/manager/TopDishesCard'

const mockFetch = jest.fn()

function respondWith(week: unknown[], month: unknown[]) {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ data: { week, month } }) })
}

describe('TopDishesCard', () => {
    beforeEach(() => {
        mockFetch.mockReset()
        global.fetch = mockFetch
    })

    afterEach(cleanup)

    it('lists this week, then this month when its tab is chosen', async () => {
        respondWith(
            [{ menuItemId: 'm1', name: 'Burger', quantity: 3 }],
            [{ menuItemId: 'm2', name: 'Soup', quantity: 9 }]
        )
        renderWithIntl(<TopDishesCard restaurantId="r1" />)

        expect(await screen.findByText('Burger')).toBeTruthy()
        expect(screen.queryByText('Soup')).toBeNull()

        fireEvent.mouseDown(screen.getByRole('tab', { name: 'This month' }), { button: 0 })

        expect(screen.getByText('Soup')).toBeTruthy()
        expect(screen.getByText('9 ordered')).toBeTruthy()
    })

    it('shows an empty state', async () => {
        respondWith([], [])
        renderWithIntl(<TopDishesCard restaurantId="r1" />)

        expect(await screen.findByText('No dishes ordered this week')).toBeTruthy()
    })

    it('shows an error when the request fails', async () => {
        mockFetch.mockResolvedValue({ ok: false, status: 500 })
        renderWithIntl(<TopDishesCard restaurantId="r1" />)

        expect((await screen.findByRole('alert')).textContent).toBe('Failed to load top dishes')
    })
})
