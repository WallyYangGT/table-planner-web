import type { TableInfo } from '../types'

/**
 * 设置弹窗预览（C4）：应用"桌数 tableCount + 默认每桌 defaultSeats"后的总座位投影——
 * 保留桌按各自独立上限（seatLimit ?? defaultSeats）计，新增桌按默认每桌人数计。
 * 纯函数（复审建议抽取以便单测覆盖投影口径）。
 */
export function projectSeatCount(
  tables: Pick<TableInfo, 'seatLimit'>[],
  tableCount: number,
  defaultSeats: number,
): number {
  const kept = tables.slice(0, Math.min(tableCount, tables.length))
  const keptSeats = kept.reduce((sum, t) => sum + (t.seatLimit ?? defaultSeats), 0)
  const added = Math.max(0, tableCount - tables.length) * defaultSeats
  return keptSeats + added
}
