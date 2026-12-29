/** GETs one of our API routes and returns its data, throwing if it did not arrive. */
export async function fetchData<T>(url: string): Promise<T> {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`Request failed: ${response.status}`)
    const { data } = (await response.json()) as { data: T }
    return data
}
