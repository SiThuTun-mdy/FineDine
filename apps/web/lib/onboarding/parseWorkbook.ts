import readXlsxFile from 'read-excel-file/node'
import {
    ONBOARDING_LIMITS,
    ONBOARDING_SHEETS,
    type OnboardingIssue,
    type OnboardingSheet,
} from '@restaurant-qr/shared'

export interface RawRow {
    /** Row number as Excel shows it. */
    row: number
    cells: Record<string, string>
}

export interface RawWorkbook {
    sheets: Record<OnboardingSheet, RawRow[]>
    /** Present in an exported workbook only. */
    meta: { restaurantId: string; version: string } | null
}

export type ParseResult = { workbook: RawWorkbook; issues: OnboardingIssue[] } | { workbook: null; issues: OnboardingIssue[] }

const MAX_ROWS = 2000

function fileIssue(code: OnboardingIssue['code']): ParseResult {
    return { workbook: null, issues: [{ sheet: null, row: null, column: null, code }] }
}

/** Total size of the files inside the zip, as its directory declares them. Null if not a zip. */
export function unpackedSize(file: Buffer): number | null {
    const end = file.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
    if (end < 0 || end + 22 > file.length) return null

    const count = file.readUInt16LE(end + 10)
    let offset = file.readUInt32LE(end + 16)
    let total = 0

    for (let i = 0; i < count; i++) {
        if (offset + 46 > file.length || file.readUInt32LE(offset) !== 0x02014b50) return null
        total += file.readUInt32LE(offset + 24)
        offset += 46 + file.readUInt16LE(offset + 28) + file.readUInt16LE(offset + 30) + file.readUInt16LE(offset + 32)
    }

    return total
}

const text = (value: unknown): string => {
    if (value === null || value === undefined) return ''
    if (value instanceof Date) return value.toISOString().slice(0, 10)
    return String(value).trim()
}

export async function parseWorkbook(file: Buffer): Promise<ParseResult> {
    if (file.length > ONBOARDING_LIMITS.fileBytes) return fileIssue('file_too_large')

    const size = unpackedSize(file)
    if (size === null) return fileIssue('not_xlsx')
    if (size > ONBOARDING_LIMITS.unpackedBytes) return fileIssue('file_too_large')

    let sheets
    try {
        sheets = await readXlsxFile(file, { detailed: true })
    } catch {
        return fileIssue('not_xlsx')
    }

    const issues: OnboardingIssue[] = []
    const workbook: RawWorkbook = {
        sheets: { Restaurant: [], Categories: [], MenuItems: [], Tables: [], Staff: [] },
        meta: null,
    }

    for (const name of Object.keys(ONBOARDING_SHEETS) as OnboardingSheet[]) {
        const sheet = sheets.find((s) => s.sheet === name)
        if (!sheet) {
            issues.push({ sheet: name, row: null, column: null, code: 'missing_sheet' })
            continue
        }

        const [header = [], ...rows] = sheet.cells
        const columns = header.map((cell) => text(cell?.value).toLowerCase())
        const known: readonly string[] = [...ONBOARDING_SHEETS[name], 'id']

        for (const column of columns) {
            if (column && !known.includes(column)) issues.push({ sheet: name, row: 1, column, code: 'unknown_column' })
        }
        for (const column of ONBOARDING_SHEETS[name]) {
            if (!columns.includes(column)) issues.push({ sheet: name, row: 1, column, code: 'missing_column' })
        }

        if (rows.length > MAX_ROWS) {
            issues.push({ sheet: name, row: null, column: null, code: 'too_many_rows' })
            continue
        }

        rows.forEach((cells, index) => {
            const row = index + 2
            const record: Record<string, string> = {}

            columns.forEach((column, i) => {
                if (!known.includes(column)) return
                if (cells[i]?.formula) issues.push({ sheet: name, row, column, code: 'formula' })
                record[column] = text(cells[i]?.value)
            })

            if (Object.values(record).some(Boolean)) workbook.sheets[name].push({ row, cells: record })
        })
    }

    const meta = sheets.find((s) => s.sheet === 'Meta')
    if (meta) {
        const values = Object.fromEntries(meta.cells.map((c) => [text(c[0]?.value), text(c[1]?.value)]))
        if (values.restaurant_id && values.version) {
            workbook.meta = { restaurantId: values.restaurant_id, version: values.version }
        }
    }

    return { workbook, issues }
}
