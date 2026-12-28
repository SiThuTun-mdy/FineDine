/** Holds the language a guest or staff member chose. */
export const LOCALE_COOKIE = 'NEXT_LOCALE'

/** Remembers which restaurant a guest is at, for pages whose URL does not say. */
export const RESTAURANT_COOKIE = 'fd_restaurant'

/** Set by the middleware so the request config knows whose default language applies. */
export const RESTAURANT_HEADER = 'x-restaurant-id'
