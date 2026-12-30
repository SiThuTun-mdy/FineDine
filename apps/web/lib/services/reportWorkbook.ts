import writeXlsxFile from 'write-excel-file/universal'
import { localizedText, type Locale, type ReportQuery, type SalesReport } from '@restaurant-qr/shared'
import en from '@/messages/en.json'
import my from '@/messages/my.json'
import { METHOD_LABELS, ORDER_TYPE_LABELS, WEEKDAY_LABELS } from '@/lib/reportLabels'

type Value = string | number | null

// Text is written as text, so a name starting with "=" is never a formula
const cell = (value: Value) =>
    value === null ? null : typeof value === 'number' ? { value, type: Number } : { value, type: String }

/** The report as a spreadsheet, one sheet for each section of the screen. */
export async function reportWorkbook(report: SalesReport, query: ReportQuery, locale: Locale): Promise<Buffer> {
    const words = (locale === 'my' ? my : en).reports
    const word = (key: keyof typeof words) => words[key]

    const sheet = (name: string, header: string[], rows: Value[][]) => ({
        sheet: name,
        data: [
            header.map((value) => ({ value, type: String, fontWeight: 'bold' as const })),
            ...rows.map((row) => row.map(cell)),
        ],
        columns: header.map((_, index) => ({ width: index === 0 ? 32 : 18 })),
    })

    const { summary, attention } = report
    const figures = [
        'grossSales',
        'discounts',
        'netSales',
        'tax',
        'received',
        'refunds',
        'receivedAfterRefunds',
        'paidBills',
        'averageBill',
    ] as const

    const sheets = [
        sheet(word('summary'), [word('period'), `${query.from} - ${query.to}`], figures.map((key) => [word(key), summary[key]])),
        sheet(
            word('trend'),
            [word('from'), word('paidBills'), word('netSales'), word('received'), word('refunds')],
            report.trend.map((t) => [t.period, t.paidBills, t.netSales, t.received, t.refunds])
        ),
        sheet(
            word('items'),
            [word('items'), word('paidQuantity'), word('grossSales')],
            report.items.map((i) => [localizedText(i, locale).name, i.quantity, i.amount])
        ),
        sheet(
            word('categories'),
            [word('categories'), word('paidQuantity'), word('grossSales')],
            report.categories.map((c) => [localizedText(c, locale).name, c.quantity, c.amount])
        ),
        sheet(
            word('tables'),
            [word('tables'), word('paidBills'), word('netSales'), word('averageMinutes')],
            report.tables.map((t) => [t.tableNumber, t.paidBills, t.netSales, t.averageMinutes])
        ),
        sheet(
            word('paymentMethods'),
            [word('paymentMethods'), word('paidBills'), word('received'), word('refunds')],
            report.paymentMethods.map((m) => [word(METHOD_LABELS[m.method]), m.paidBills, m.received, m.refunds])
        ),
        sheet(
            word('orderTypes'),
            [word('orderTypes'), word('paidBills'), word('netSales')],
            report.orderTypes.map((o) => [word(ORDER_TYPE_LABELS[o.orderType]), o.paidBills, o.netSales])
        ),
        sheet(
            word('peakHours'),
            [word('peakHours'), word('orders')],
            [
                ...report.hours.map((h): Value[] => [`${String(h.hour).padStart(2, '0')}:00`, h.orders]),
                ...report.weekdays.map((d): Value[] => [word(WEEKDAY_LABELS[d.weekday - 1]), d.orders]),
            ]
        ),
        sheet(
            word('attention'),
            [word('attention'), word('orders'), word('amount')],
            (['cancelled', 'servedUnpaid', 'cancelledPaid'] as const).map((key) => [
                word(key),
                attention[key].count,
                attention[key].value,
            ])
        ),
    ]

    const blob = await writeXlsxFile(sheets as never).toBlob()
    return Buffer.from(await blob.arrayBuffer())
}
