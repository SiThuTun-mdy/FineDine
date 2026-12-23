// Start of the current calendar week (Monday) and calendar month, in the
// viewer's local time, matching how the manager dashboard defines "today".
export function getPeriodStarts(now: Date): { weekStart: Date; monthStart: Date } {
    const daysSinceMonday = (now.getDay() + 6) % 7

    return {
        weekStart: new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysSinceMonday),
        monthStart: new Date(now.getFullYear(), now.getMonth(), 1),
    }
}
