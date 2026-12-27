/**
 * @jest-environment jsdom
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { renderWithIntl } from '../helpers/renderWithIntl'
import InstallButton from '../../apps/web/components/pwa/InstallButton'

function fireInstallPrompt() {
    const prompt = jest.fn().mockResolvedValue(undefined)
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt })
    act(() => {
        window.dispatchEvent(event)
    })
    return { event, prompt }
}

const queryButton = () => screen.queryByRole('button', { name: 'Install app' })

describe('InstallButton', () => {
    afterEach(() => {
        act(() => {
            window.dispatchEvent(new Event('appinstalled'))
        })
        cleanup()
    })

    it('renders nothing until the browser offers installation', () => {
        renderWithIntl(<InstallButton />)

        expect(queryButton()).toBeNull()
    })

    it('shows the button and suppresses the browser banner when installable', () => {
        renderWithIntl(<InstallButton />)

        const { event } = fireInstallPrompt()

        expect(queryButton()).not.toBeNull()
        expect(event.defaultPrevented).toBe(true)
    })

    it('shows the button when the prompt arrived before it mounted', () => {
        fireInstallPrompt()

        renderWithIntl(<InstallButton />)

        expect(queryButton()).not.toBeNull()
    })

    it('prompts once, then hides', async () => {
        renderWithIntl(<InstallButton />)
        const { prompt } = fireInstallPrompt()

        await act(async () => {
            fireEvent.click(queryButton()!)
        })

        expect(prompt).toHaveBeenCalledTimes(1)
        expect(queryButton()).toBeNull()
    })

    it('hides once the app is installed', () => {
        renderWithIntl(<InstallButton />)
        fireInstallPrompt()

        act(() => {
            window.dispatchEvent(new Event('appinstalled'))
        })

        expect(queryButton()).toBeNull()
    })
})
