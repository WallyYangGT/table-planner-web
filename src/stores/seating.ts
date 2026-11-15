import { computed, reactive } from 'vue'
import type { Guest, Multiplier, Settings, TableInfo } from '../types'

function uid(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}_${Date.now().toString(36)}_${rand}`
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

/** 按桌数重建桌位：已存在的桌保留原 id 与名字 */
function rebuildTables(count: number): void {
  const next: TableInfo[] = []
  for (let i = 0; i < count; i++) {
    next.push(state.tables[i] ?? { id: uid('t'), name: defaultTableName(i) })
  }
  state.tables = next
}

rebuildTables(state.settings.tableCount)

/* ---- 查询 ---- */

const settings = computed<Settings>(() => state.settings)
const tables = computed<TableInfo[]>(() => state.tables)
const guests = computed<Guest[]>(() => state.guests)

/** 总人数（含倍数） */
const totalHeadcount = computed(() => state.guests.reduce((sum, g) => sum + g.multiplier, 0))

/** 已安排人数（含倍数） */
const assignedHeadcount = computed(() =>
  state.guests.reduce((sum, g) => (g.tableId ? sum + g.multiplier : sum), 0),
)

const unassignedHeadcount = computed(() => totalHeadcount.value - assignedHeadcount.value)

const totalSeats = computed(() => state.settings.tableCount * state.settings.seatsPerTable)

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
  addGuest,
  removeGuest,
  renameGuest,
  cycleMultiplier,
}
