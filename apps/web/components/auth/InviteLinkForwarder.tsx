'use client'

import { useEffect } from 'react'
import { inviteForwardPath } from '@/lib/inviteLink'

/** Takes an invite link that landed elsewhere, usually on the login page, to set a password. */
export default function InviteLinkForwarder() {
    useEffect(() => {
        const target = inviteForwardPath(window.location.pathname, window.location.hash)
        if (target) window.location.replace(target)
    }, [])

    return null
}
