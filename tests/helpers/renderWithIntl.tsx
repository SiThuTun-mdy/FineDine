import type { ReactElement, ReactNode } from 'react'
import { render } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import type { Locale } from '../../packages/shared/src'
import en from '../../apps/web/messages/en.json'
import my from '../../apps/web/messages/my.json'

const messages = { en, my }

/** Renders a component with the app's real messages in the given language. */
export function renderWithIntl(ui: ReactElement, locale: Locale = 'en') {
    return render(ui, {
        wrapper: ({ children }: { children: ReactNode }) => (
            <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="Asia/Yangon">
                {children}
            </NextIntlClientProvider>
        ),
    })
}
