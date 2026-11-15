/** 宾客人数标记：一位宾客代表一家几口 */
export type Multiplier = 1 | 2 | 3

export interface Guest {
  id: string
  name: string
  multiplier: Multiplier
  /** null = 未安排，在左侧名单 */
  tableId: string | null
  /** 桌内排序 */
  order: number
}

export interface TableInfo {
  id: string
  name: string
}

export interface Settings {
  /** 桌数 1–50 */
  tableCount: number
  /** 每桌人数 1–20 */
  seatsPerTable: number
}
