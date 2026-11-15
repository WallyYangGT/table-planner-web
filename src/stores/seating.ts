import { computed, reactive } from 'vue'
import type { Guest, Multiplier, Settings, TableInfo } from '../types'

export const TABLE_COUNT_MIN = 1
export const TABLE_COUNT_MAX = 50
export const SEATS_PER_TABLE_MIN = 1
export const SEATS_PER_TABLE_MAX = 20

function uid(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}_${Date.now().toString(36)}_${rand}`
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

/** 模块级单例：全部组件共享同一份状态 */
const state = reactive({
  settings: { tableCount: 10, seatsPerTable: 10 } as Settings,
  tables: [] as TableInfo[],
  guests: [] as Guest[],
})

function defaultTableName(index: number): string {
  return `${index + 1}桌`
}

/**
 * 重建桌位到目标数量（桌数唯一真源，settings.tableCount 始终与其同步）：
 * - 已有桌按原 id/名字保留（M3 桌名编辑后不丢）
 * - 增桌追加默认名；减桌时把被移除桌上的宾客全部退回未安排，绝不静默丢弃
 */
function rebuildTables(targetCount: number): void {
  const next: TableInfo[] = []
  for (let i = 0; i < targetCount; i++) {
    next.push(state.tables[i] ?? { id: uid('t'), name: defaultTableName(i) })
  }
  const keptIds = new Set(next.map((t) => t.id))
  for (const guest of state.guests) {
    if (guest.tableId && !keptIds.has(guest.tableId)) {
      guest.tableId = null
      guest.order = 0
    }
  }
  state.tables = next
  state.settings.tableCount = next.length
}

rebuildTables(state.settings.tableCount)

/* ---- 查询 ---- */

const settings = computed<Settings>(() => state.settings)
const tables = computed<TableInfo[]>(() => state.tables)
const guests = computed<Guest[]>(() => state.guests)

/** 桌 id 集合：用于外键完整性（导入/异常数据的兜底防线） */
const tableIds = computed(() => new Set(state.tables.map((t) => t.id)))

/** 总人数（含倍数） */
const totalHeadcount = computed(() => state.guests.reduce((sum, g) => sum + g.multiplier, 0))

/** 已安排人数（含倍数）：只统计 tableId 仍存在于当前桌位的宾客 */
const assignedHeadcount = computed(() =>
  state.guests.reduce(
    (sum, g) => (g.tableId && tableIds.value.has(g.tableId) ? sum + g.multiplier : sum),
    0,
  ),
)

const unassignedHeadcount = computed(() => totalHeadcount.value - assignedHeadcount.value)

const totalSeats = computed(() => state.tables.length * state.settings.seatsPerTable)

/** 未安排宾客（左侧名单） */
const unassignedGuests = computed(() => state.guests.filter((g) => g.tableId === null))

/** 某桌当前人数（含倍数） */
function tableHeadcount(tableId: string): number {
  return state.guests.reduce((sum, g) => (g.tableId === tableId ? sum + g.multiplier : sum), 0)
}

/** 某桌宾客，按桌内排序 */
function guestsOf(tableId: string): Guest[] {
  return state.guests
    .filter((g) => g.tableId === tableId)
    .sort((a, b) => a.order - b.order)
}

/* ---- 操作 ---- */

/** 统一的设置入口：clamp → 重建桌位 → 迁移被移除桌的宾客（M3 设置弹窗调用） */
function applySettings(next: Partial<Pick<Settings, 'tableCount' | 'seatsPerTable'>>): void {
  state.settings.seatsPerTable = clamp(
    next.seatsPerTable ?? state.settings.seatsPerTable,
    SEATS_PER_TABLE_MIN,
    SEATS_PER_TABLE_MAX,
  )
  rebuildTables(
    clamp(next.tableCount ?? state.settings.tableCount, TABLE_COUNT_MIN, TABLE_COUNT_MAX),
  )
}

function addGuest(name: string): void {
  const trimmed = name.trim()
  if (!trimmed) return
  state.guests.push({ id: uid('g'), name: trimmed, multiplier: 1, tableId: null, order: 0 })
}

function removeGuest(id: string): void {
  const index = state.guests.findIndex((g) => g.id === id)
  if (index !== -1) state.guests.splice(index, 1)
}

function renameGuest(id: string, name: string): void {
  const trimmed = name.trim()
  const guest = state.guests.find((g) => g.id === id)
  if (guest && trimmed) guest.name = trimmed
}

/** ×1 → ×2 → ×3 → ×1 */
function cycleMultiplier(id: string): void {
  const guest = state.guests.find((g) => g.id === id)
  if (guest) guest.multiplier = ((guest.multiplier % 3) + 1) as Multiplier
}

export const seatingStore = {
  settings,
  tables,
  guests,
  totalHeadcount,
  assignedHeadcount,
  unassignedHeadcount,
  totalSeats,
  unassignedGuests,
  tableHeadcount,
  guestsOf,
  applySettings,
  addGuest,
  removeGuest,
  renameGuest,
  cycleMultiplier,
}
