// 엑셀(.xlsx)이나 CSV 파일을 글자 표(줄과 칸)로 읽고, 표를 엑셀 파일로 내려받는다.
// 파일은 브라우저 안에서만 읽는다. 서버로 보내지 않는다.
// 엑셀을 다루는 부품(exceljs)은 크기가 커서 파일을 고를 때만 불러온다.
import { pad } from '@/domain/dates'
import { parseDelimited } from '@/domain/attendanceImport'

/** 엑셀 칸의 값을 글자로. 날짜 칸은 'YYYY-MM-DD HH:MM:SS', 시각만 있는 칸은 'HH:MM:SS'로 바꾼다. */
function cellText(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) {
    const date = `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`
    const time = `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}`
    // 엑셀에서 시각만 넣은 칸은 1899년 12월 30일의 시각으로 온다.
    if (v.getUTCFullYear() < 1900) return time
    return time === '00:00:00' ? date : `${date} ${time}`
  }
  if (typeof v === 'object') {
    const o = v as { text?: unknown; result?: unknown; richText?: { text: string }[] }
    if (Array.isArray(o.richText)) return o.richText.map((r) => r.text).join('')
    if (o.result !== undefined) return cellText(o.result)
    if (o.text !== undefined) return cellText(o.text)
    return ''
  }
  return String(v).trim()
}

/** 파일을 줄과 칸으로 읽는다. 엑셀은 첫 번째 시트만 읽는다. */
export async function readTableFile(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.xls')) throw new Error('옛 엑셀 형식(.xls)은 읽지 못해요. 엑셀에서 .xlsx나 CSV로 다시 저장해서 올려 주세요.')
  const buf = await file.arrayBuffer()

  if (name.endsWith('.xlsx')) {
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buf)
    const ws = wb.worksheets[0]
    if (!ws) return []
    const rows: string[][] = []
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = []
      for (let c = 1; c <= ws.columnCount; c++) cells.push(cellText(row.getCell(c).value))
      rows.push(cells)
    })
    return rows
  }

  // CSV나 글 파일: UTF-8로 읽어 보고, 깨지면 예전 한글 방식(EUC-KR)으로 읽는다.
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    text = new TextDecoder('euc-kr').decode(buf)
  }
  return parseDelimited(text)
}

export interface Sheet {
  name: string
  /** 열 이름 위에 두는 제목 줄(병원 이름, 날짜 등). 첫 줄은 크게 쓴다 */
  top?: string[]
  header: string[]
  rows: (string | number)[][]
}

/** 표를 엑셀 파일로 내려받는다. 첫 줄은 열 이름이다. */
export function downloadExcel(fileName: string, sheetName: string, header: string[], rows: (string | number)[][]): Promise<void> {
  return downloadExcelSheets(fileName, [{ name: sheetName, header, rows }])
}

/** 시트가 여러 개인 엑셀 파일을 내려받는다(④에서 더함). 시트마다 첫 줄은 열 이름이다. */
export async function downloadExcelSheets(fileName: string, sheets: Sheet[]): Promise<void> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  for (const { name, top = [], header, rows } of sheets) {
    // 엑셀의 시트 이름은 31자까지이고 몇몇 기호를 쓰지 못한다.
    const ws = wb.addWorksheet(name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))
    top.forEach((text, i) => {
      ws.addRow([text]).font = i === 0 ? { bold: true, size: 14 } : {}
    })
    if (top.length) ws.addRow([])
    ws.addRow(header).font = { bold: true }
    for (const r of rows) ws.addRow(r)
    ws.columns.forEach((col, i) => {
      const longest = Math.max(header[i]?.length ?? 0, ...rows.map((r) => String(r[i] ?? '').length))
      col.width = Math.min(40, Math.max(8, longest * 1.6 + 2))
    })
    ws.views = [{ state: 'frozen', ySplit: top.length ? top.length + 2 : 1 }]
  }
  const out = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
