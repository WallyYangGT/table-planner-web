import type { Guest, TableInfo } from '../types'

/**
 * CSV 座次表导出（M10）。
 * 格式：列为桌（表头用桌名），首列"序号"= 1..N；×n 宾客在同一列连续 n 行重复名字；空位留空。
 * 编码：UTF-8 带 BOM + CRLF，Windows Excel 直接打开不乱码。
 *
 * 超员桌导出策略（决策记录见项目书 §13）：数据行数取「各桌生效上限与所有桌实际人数的最大值」，
 * 超员桌按桌内顺序延长行数导出全部宾客——绝不截断、不丢人；其余桌在这些行留空。
 */

export interface CsvBuildInput {
  tables: TableInfo[]
  guests: Guest[]
  seatsPerTable: number
}

export interface CsvBuildResult {
  /** 完整 CSV 文本（含 BOM，行尾 CRLF） */
  content: string
  /** 数据行数（不含表头） */
  rows: number
  /** 已安排人数（含倍数，只统计桌位仍存在的宾客） */
  assignedHeads: number
  /** 未安排人数（含倍数） */
  unassignedHeads: number
  /** 未安排宾客位数（不含倍数，用于提示口径） */
  unassignedGuests: number
  /** 因超员桌比最大生效上限多出的行数 */
  extraRows: number
}

/** 防公式注入（复审 P3）：以 = + - @ 开头或以制表符/回车开头的文本，Excel 打开时可能被当公式执行，前置单引号规避 */
const FORMULA_LIKE = /^[=+\-@\t\r]/

/** CSV 单元格转义：含逗号/引号/换行时包裹双引号，内部引号翻倍（RFC 4180） */
export function csvCell(value: string): string {
  const v = FORMULA_LIKE.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v
}

export function buildSeatingCsv(input: CsvBuildInput): CsvBuildResult {
  const tableIds = new Set(input.tables.map((t) => t.id))
  const perTable = input.tables.map((t) =>
    input.guests
      .filter((g) => g.tableId === t.id)
      .sort((a, b) => a.order - b.order),
  )
  const headsOf = (list: Guest[]): number => list.reduce((sum, g) => sum + g.multiplier, 0)
  // 各桌生效上限：独立设置优先，否则跟随全局（C4）
  const limits = input.tables.map((t) => t.seatLimit ?? input.seatsPerTable)
  const maxHeads = perTable.reduce((max, list) => Math.max(max, headsOf(list)), 0)
  const maxLimit = limits.reduce((max, n) => Math.max(max, n), 0)
  const rows = Math.max(maxLimit, maxHeads, 1)

  const lines: string[] = [['序号', ...input.tables.map((t) => csvCell(t.name))].join(',')]
  for (let row = 0; row < rows; row++) {
    const cells = [String(row + 1)]
    for (const list of perTable) {
      // ×n 名字连续占 n 行；游标越过该宾客的占用区间后留空
      let cursor = 0
      let cell = ''
      for (const g of list) {
        if (row >= cursor && row < cursor + g.multiplier) {
          cell = g.name
          break
        }
        cursor += g.multiplier
      }
      cells.push(csvCell(cell))
    }
    lines.push(cells.join(','))
  }

  const assignedHeads = perTable.reduce((sum, list) => sum + headsOf(list), 0)
  const totalHeads = input.guests.reduce((sum, g) => sum + g.multiplier, 0)
  return {
    content: '\uFEFF' + lines.join('\r\n') + '\r\n',
    rows,
    assignedHeads,
    unassignedHeads: totalHeads - assignedHeads,
    unassignedGuests: input.guests.filter((g) => !g.tableId || !tableIds.has(g.tableId)).length,
    extraRows: Math.max(0, rows - maxLimit),
  }
}

function timestamp(): string {
  const d = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`
}

/** 触发浏览器下载 CSV 文件 */
export function downloadCsv(content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `坐次排序表_${timestamp()}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  // 等浏览器启动下载后再回收
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
