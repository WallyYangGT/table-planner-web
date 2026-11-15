import { computed, reactive, shallowRef, watch } from 'vue'
import type { Guest, Multiplier, Settings, TableInfo } from '../types'
import { showToast } from '../composables/useToast'
import { formatLocalDate } from '../utils/time'

export const TABLE_COUNT_MIN = 1
export const TABLE_COUNT_MAX = 50
export const SEATS_PER_TABLE_MIN = 1
export const SEATS_PER_TABLE_MAX = 20
export const GUEST_NAME_MAX = 30
export const TABLE_NAME_MAX = 12

/** 撤销/重做历史上限（C2） */
export const HISTORY_MAX = 50

/** 兼容性存储 key：勿随品牌/重构改名（改了会丢老用户数据），见 AGENTS.md §4 */
const STORAGE_KEY = 'seating-chart:v1'
/** v2（v1.1）：TableInfo 增加可选 seatLimit（C4 每桌独立上限）；v1 存档无该字段，导入时规范化为 null */
const SCHEMA_VERSION = 2
/** 支持导入的历史版本：1（无 seatLimit）→ 2；由 SCHEMA_VERSION 派生，防漂移（复审 P3） */
const SUPPORTED_SCHEMA_VERSIONS = Array.from({ length: SCHEMA_VERSION }, (_, i) => i + 1)

export type ValidateResult = { ok: true; summary: string } | { ok: false; error: string }
export type LoadResult = 'loaded' | 'empty' | 'invalid'

function uid(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}_${Date.now().toString(36)}_${rand}`
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** 非法值（null/空串/空白串/非有限数）回退到 fallback 而不是最小值，防误减桌（终审 P2-3/P2-5） */
function sanitize(value: unknown, fallback: number, min: number, max: number): number {
  if (value === null || value === undefined || value === '') return clamp(fallback, min, max)
  if (typeof value === 'string' && value.trim() === '') return clamp(fallback, min, max)
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? clamp(Math.round(n), min, max) : clamp(fallback, min, max)
}

export interface StoreOptions {
  /**
   * 注入存储实现；显式传 null = 禁用持久化。
   * 缺省时取 window.localStorage（不存在则禁用）。
   */
  storage?: Storage | null
  /** 是否注册 pagehide/visibilitychange 立即落盘监听（默认 true；测试传 false） */
  registerLifecycle?: boolean
}

export type SeatingStore = ReturnType<typeof createSeatingStore>

/** 缺省存储解析：localStorage 的 getter 本身可能抛 SecurityError（禁存储策略/沙箱 iframe），必须兜底为内存模式（复审 P1-2） */
function resolveDefaultStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

/**
 * 工厂化的座次 store：浏览器里以模块级单例使用（见文件底部），
 * 测试中可注入 mock storage / 关闭生命周期监听实现完全隔离。
 */
export function createSeatingStore(options: StoreOptions = {}) {
  const storage = options.storage !== undefined ? options.storage : resolveDefaultStorage()
  const registerLifecycle = options.registerLifecycle ?? true

  const state = reactive({
    schemaVersion: SCHEMA_VERSION,
    settings: { tableCount: 10, seatsPerTable: 10 } as Settings,
    tables: [] as TableInfo[],
    guests: [] as Guest[],
  })

  function defaultTableName(index: number): string {
    return `${index + 1}桌`
  }

  /**
   * 重建桌位到目标数量（桌数唯一真源，settings.tableCount 始终与其同步）：
   * - 已有桌按下标保留原 id/名字（S3 桌名编辑后不丢；当前不支持桌排序）
   * - 增桌追加默认名；减桌时把被移除桌上的宾客全部退回未安排，绝不静默丢弃
   */
  function rebuildTables(targetCount: number): void {
    const next: TableInfo[] = []
    for (let i = 0; i < targetCount; i++) {
      next.push(state.tables[i] ?? { id: uid('t'), name: defaultTableName(i), seatLimit: null })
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

  /** 只读快照：组件不能直接改 settings，必须走 applySettings（终审 P2-2） */
  const settings = computed<Readonly<Settings>>(() => ({ ...state.settings }))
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

  const totalSeats = computed(() =>
    state.tables.reduce(
      (sum, t) => sum + (t.seatLimit ?? state.settings.seatsPerTable),
      0,
    ),
  )

  /** 未安排宾客（左侧名单）：悬空 tableId 也视为未安排，保证宾客一定可见（终审 P2-4） */
  const unassignedGuests = computed(() =>
    state.guests.filter((g) => !g.tableId || !tableIds.value.has(g.tableId)),
  )

  /** 已安排宾客（折叠区） */
  const assignedGuests = computed(() =>
    state.guests.filter((g) => g.tableId && tableIds.value.has(g.tableId)),
  )

  /** 某桌当前人数（含倍数） */
  function tableHeadcount(tableId: string): number {
    return state.guests.reduce((sum, g) => (g.tableId === tableId ? sum + g.multiplier : sum), 0)
  }

  /** 桌位生效上限：独立设置优先，否则跟随全局（C4） */
  function tableSeatLimit(tableId: string): number {
    const t = state.tables.find((x) => x.id === tableId)
    return t?.seatLimit ?? state.settings.seatsPerTable
  }

  /** 使用独立上限的桌数（设置弹窗/桌区摘要展示用） */
  const customLimitCount = computed(() => state.tables.filter((t) => t.seatLimit !== null).length)

  /** 某桌宾客，按桌内排序 */
  function guestsOf(tableId: string): Guest[] {
    return state.guests
      .filter((g) => g.tableId === tableId)
      .sort((a, b) => a.order - b.order)
  }

  /* ---- 撤销/重做（C2）：快照式历史 ----
   * 任何"真正发生了变化"的变更前拍快照压栈；no-op（非法落点、同名重命名等）不入栈。
   * autoBalance / 启动恢复等批量过程用 historySuspended 暂停，只记一步。 */

  interface Snapshot {
    settings: Settings
    tables: TableInfo[]
    guests: Guest[]
  }

  function takeSnapshot(): Snapshot {
    return {
      settings: { ...state.settings },
      tables: state.tables.map((t) => ({ ...t })),
      guests: state.guests.map((g) => ({ ...g })),
    }
  }

  const undoStack = shallowRef<Snapshot[]>([])
  const redoStack = shallowRef<Snapshot[]>([])
  /** 暂停历史记录的深度计数：autoBalance 等批量操作整体只记一步（复审 P3 防御性） */
  let historySuspendDepth = 0

  function pushUndo(snap: Snapshot): void {
    const next = [...undoStack.value, snap]
    undoStack.value = next.length > HISTORY_MAX ? next.slice(next.length - HISTORY_MAX) : next
  }

  /** 变更后调用：状态确实变化才把变更前快照压入撤销栈，并清空重做栈 */
  function commitChanged(before: Snapshot): void {
    if (historySuspendDepth > 0) return
    if (JSON.stringify(takeSnapshot()) === JSON.stringify(before)) return
    pushUndo(before)
    redoStack.value = []
  }

  function restoreSnapshot(snap: Snapshot): void {
    state.guests = snap.guests.map((g) => ({ ...g }))
    state.tables = snap.tables.map((t) => ({ ...t }))
    state.settings = { ...snap.settings }
  }

  function undo(): boolean {
    const stack = undoStack.value
    if (stack.length === 0) return false
    const snap = stack[stack.length - 1]
    undoStack.value = stack.slice(0, -1)
    redoStack.value = [...redoStack.value, takeSnapshot()]
    restoreSnapshot(snap)
    return true
  }

  function redo(): boolean {
    const stack = redoStack.value
    if (stack.length === 0) return false
    const snap = stack[stack.length - 1]
    redoStack.value = stack.slice(0, -1)
    undoStack.value = [...undoStack.value, takeSnapshot()]
    restoreSnapshot(snap)
    return true
  }

  const canUndo = computed(() => undoStack.value.length > 0)
  const canRedo = computed(() => redoStack.value.length > 0)

  /* ---- 操作 ---- */

  /** 统一的设置入口：净化输入 → 重建桌位 → 迁移被移除桌的宾客 */
  function applySettings(next: Partial<Pick<Settings, 'tableCount' | 'seatsPerTable'>>): void {
    const before = takeSnapshot()
    state.settings.seatsPerTable = sanitize(
      next.seatsPerTable ?? state.settings.seatsPerTable,
      state.settings.seatsPerTable,
      SEATS_PER_TABLE_MIN,
      SEATS_PER_TABLE_MAX,
    )
    rebuildTables(
      sanitize(
        next.tableCount ?? state.tables.length,
        state.tables.length,
        TABLE_COUNT_MIN,
        TABLE_COUNT_MAX,
      ),
    )
    commitChanged(before)
  }

  /** 宾客能否坐到某桌：同桌内移动直接放行；跨桌按 该桌生效上限-当前人数-倍数 判断（C4） */
  function canSeat(guestId: string, tableId: string): boolean {
    const guest = state.guests.find((g) => g.id === guestId)
    if (!guest || !tableIds.value.has(tableId)) return false
    if (guest.tableId === tableId) return true
    return tableHeadcount(tableId) + guest.multiplier <= tableSeatLimit(tableId)
  }

  /**
   * 把宾客移到某桌（tableId=null 退回名单）的指定位置。
   * 语义：先从原位剔除，再插入目标桌"剔除后序列"的 index 位（缺省桌尾）。
   * 容量校验不通过时不改动任何状态并返回 false。
   */
  function moveGuest(guestId: string, tableId: string | null, index?: number): boolean {
    const guest = state.guests.find((g) => g.id === guestId)
    if (!guest) return false
    if (tableId !== null && !canSeat(guestId, tableId)) return false
    const before = takeSnapshot()

    const fromTableId = guest.tableId
    if (fromTableId) {
      // 原桌剔除自身后重排
      const rest = state.guests
        .filter((g) => g.tableId === fromTableId && g.id !== guestId)
        .sort((a, b) => a.order - b.order)
      rest.forEach((g, i) => (g.order = i))
    }

    guest.tableId = tableId
    if (tableId === null) {
      guest.order = 0
      commitChanged(before)
      return true
    }

    const seq = state.guests
      .filter((g) => g.tableId === tableId && g.id !== guestId)
      .sort((a, b) => a.order - b.order)
    const pos =
      index === undefined || !Number.isFinite(index)
        ? seq.length
        : clamp(Math.round(index), 0, seq.length)
    seq.splice(pos, 0, guest)
    seq.forEach((g, i) => (g.order = i))
    commitChanged(before)
    return true
  }

  function addGuest(name: string): void {
    const trimmed = name.trim().slice(0, GUEST_NAME_MAX)
    if (!trimmed) return
    const before = takeSnapshot()
    state.guests.push({ id: uid('g'), name: trimmed, multiplier: 1, tableId: null, order: 0 })
    commitChanged(before)
  }

  function removeGuest(id: string): void {
    const index = state.guests.findIndex((g) => g.id === id)
    if (index === -1) return
    const before = takeSnapshot()
    const tableId = state.guests[index].tableId
    state.guests.splice(index, 1)
    if (tableId) renumberTable(tableId)
    commitChanged(before)
  }

  /** 把某桌宾客的 order 压缩为 0..n-1（M4 CSV 与排序依赖连续 order） */
  function renumberTable(tableId: string): void {
    state.guests
      .filter((g) => g.tableId === tableId)
      .sort((a, b) => a.order - b.order)
      .forEach((g, i) => (g.order = i))
  }

  function renameGuest(id: string, name: string): boolean {
    const trimmed = name.trim().slice(0, GUEST_NAME_MAX)
    const guest = state.guests.find((g) => g.id === id)
    if (!guest || !trimmed || guest.name === trimmed) return false
    const before = takeSnapshot()
    guest.name = trimmed
    commitChanged(before)
    return true
  }

  /** ×1 → ×2 → ×3 → ×1 */
  function cycleMultiplier(id: string): void {
    const guest = state.guests.find((g) => g.id === id)
    if (!guest) return
    const before = takeSnapshot()
    guest.multiplier = ((guest.multiplier % 3) + 1) as Multiplier
    commitChanged(before)
  }

  /** 桌名编辑（S3）：trim + 截断，空名拒绝 */
  function renameTable(id: string, name: string): boolean {
    const trimmed = name.trim().slice(0, TABLE_NAME_MAX)
    const table = state.tables.find((t) => t.id === id)
    if (!table || !trimmed || table.name === trimmed) return false
    const before = takeSnapshot()
    table.name = trimmed
    commitChanged(before)
    return true
  }

  /**
   * 为单桌设置独立上限（C4）：null 恢复跟随全局；数值钳位 1–20。
   * 全局 seatsPerTable 调整不会清除独立上限（跟随全局的桌才受影响）。
   * 上限调到低于现有人数时与全局收缩口径一致：保留现状标红，不自动移出宾客。
   */
  function setTableSeatLimit(tableId: string, limit: number | null): boolean {
    const table = state.tables.find((t) => t.id === tableId)
    if (!table) return false
    const next =
      limit === null
        ? null
        : sanitize(
            limit,
            table.seatLimit ?? state.settings.seatsPerTable,
            SEATS_PER_TABLE_MIN,
            SEATS_PER_TABLE_MAX,
          )
    if (table.seatLimit === next) return false
    const before = takeSnapshot()
    table.seatLimit = next
    commitChanged(before)
    return true
  }

  /**
   * 一键自动均分（C1）：未安排宾客按"剩余容量最大且装得下"贪心分桌，大家庭（×3）优先。
   * 座位不足时剩余宾客留在名单并计数返回，绝不丢人；整个过程只记一步撤销。
   */
  function autoBalance(): {
    placedGuests: number
    placedHeads: number
    leftoverGuests: number
    leftoverHeads: number
  } {
    const before = takeSnapshot()
    let placedGuests = 0
    let placedHeads = 0
    let leftoverGuests = 0
    let leftoverHeads = 0

    historySuspendDepth++
    try {
      const pool = state.guests
        .filter((g) => !g.tableId || !tableIds.value.has(g.tableId))
        .sort((a, b) => b.multiplier - a.multiplier)
      for (const g of pool) {
        let bestId: string | null = null
        let bestRemaining = -Infinity
        for (const t of state.tables) {
          const remaining = tableSeatLimit(t.id) - tableHeadcount(t.id)
          if (remaining >= g.multiplier && remaining > bestRemaining) {
            bestRemaining = remaining
            bestId = t.id
          }
        }
        // moveGuest 内部会再校验一次；万一失败按 leftover 计数，绝不误报"已安排"
        if (bestId && moveGuest(g.id, bestId)) {
          placedGuests++
          placedHeads += g.multiplier
        } else {
          leftoverGuests++
          leftoverHeads += g.multiplier
        }
      }
    } finally {
      historySuspendDepth--
      // 放在 finally：即使理论异常中断，也把变更前状态记入撤销栈（终审 P3）
      commitChanged(before)
    }
    return { placedGuests, placedHeads, leftoverGuests, leftoverHeads }
  }

  /* ---- 持久化（M9/M11）：localStorage 自动保存 + 存档校验/恢复 ---- */

  interface ArchivePayload {
    schemaVersion: number
    savedAt?: string
    settings: { tableCount: number; seatsPerTable: number }
    tables: { id: string; name: string; seatLimit?: number | null }[]
    guests: { id: string; name: string; multiplier: number; tableId: string | null; order: number }[]
  }

  /** 结构性校验（整体拒绝，含条目级）；值域问题留到 applyArchive 里宽松规范化 */
  function validateArchive(raw: unknown): ValidateResult {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: '文件内容不是有效的存档（JSON 对象）' }
    }
    const p = raw as Partial<ArchivePayload>
    if (!SUPPORTED_SCHEMA_VERSIONS.includes(p.schemaVersion as 1 | 2)) {
      return {
        ok: false,
        error: `存档版本不兼容（支持 ${SUPPORTED_SCHEMA_VERSIONS.join('/')}，实际 ${String(p.schemaVersion)}）`,
      }
    }
    const settings = p.settings as ArchivePayload['settings'] | undefined
    const settingsValid =
      !!settings &&
      typeof settings === 'object' &&
      typeof settings.tableCount === 'number' &&
      typeof settings.seatsPerTable === 'number' &&
      Number.isFinite(settings.tableCount) &&
      Number.isFinite(settings.seatsPerTable) &&
      settings.tableCount >= TABLE_COUNT_MIN &&
      settings.tableCount <= TABLE_COUNT_MAX &&
      settings.seatsPerTable >= SEATS_PER_TABLE_MIN &&
      settings.seatsPerTable <= SEATS_PER_TABLE_MAX
    if (!settingsValid) {
      return {
        ok: false,
        error: `存档 settings 无效（桌数需为 ${TABLE_COUNT_MIN}–${TABLE_COUNT_MAX}，每桌人数需为 ${SEATS_PER_TABLE_MIN}–${SEATS_PER_TABLE_MAX} 的数字）`,
      }
    }
    if (!Array.isArray(p.tables) || !Array.isArray(p.guests)) {
      return { ok: false, error: '存档缺少 tables/guests 数据' }
    }
    // 条目级结构校验：畸形条目整体拒绝，杜绝"摘要虚高、导入静默丢条"
    for (let i = 0; i < p.tables.length; i++) {
      const t = p.tables[i]
      if (!t || typeof t !== 'object' || Array.isArray(t)) {
        return { ok: false, error: `存档第 ${i + 1} 个桌位条目格式无效` }
      }
      if (
        t.seatLimit !== undefined &&
        t.seatLimit !== null &&
        (typeof t.seatLimit !== 'number' || !Number.isFinite(t.seatLimit))
      ) {
        return { ok: false, error: `存档第 ${i + 1} 个桌位条目 seatLimit 无效` }
      }
    }
    for (let i = 0; i < p.guests.length; i++) {
      const g = p.guests[i]
      if (!g || typeof g !== 'object' || Array.isArray(g)) {
        return { ok: false, error: `存档第 ${i + 1} 个宾客条目格式无效` }
      }
    }
    const headcount = p.guests.reduce((sum, g) => {
      // 摘要与 applyArchive 使用同一套倍数钳位，避免"摘要虚高"
      const m = clamp(Math.round(Number(g?.multiplier)) || 1, 1, 3) || 1
      return sum + m
    }, 0)
    const savedAt =
      typeof p.savedAt === 'string' ? ` · 保存于 ${formatLocalDate(p.savedAt) ?? '未知日期'}` : ''
    const tableNote =
      p.tables.length > TABLE_COUNT_MAX ? ` · 超出 ${TABLE_COUNT_MAX} 桌的部分将退回名单` : ''
    return {
      ok: true,
      summary: `${p.tables.length} 桌 · ${p.guests.length} 位宾客（约 ${headcount} 人）${tableNote}${savedAt}`,
    }
  }

  /**
   * 应用存档（假定已通过 validateArchive）：宽松规范化值域——
   * multiplier 钳到 1–3、悬空 tableId 置 null、order 非法置 0、重复 id 重新生成、
   * 名称 trim + 截断、桌数超过上限的部分退回名单、导入后按桌压缩 order 为 0..n-1。
   */
  function applyArchive(raw: unknown): void {
    const before = takeSnapshot()
    const p = raw as ArchivePayload

    const allTables: TableInfo[] = []
    const seenTableIds = new Set<string>()
    for (const t of p.tables) {
      let id = typeof t.id === 'string' && t.id ? t.id : uid('t')
      if (seenTableIds.has(id)) id = uid('t')
      seenTableIds.add(id)
      const name =
        typeof t.name === 'string' && t.name.trim()
          ? t.name.trim().slice(0, TABLE_NAME_MAX)
          : defaultTableName(allTables.length)
      // v1 存档无 seatLimit → null；v2 的值钳位 1–20（迁移入口，§13.4）
      const seatLimit =
        typeof t.seatLimit === 'number' && Number.isFinite(t.seatLimit)
          ? clamp(Math.round(t.seatLimit), SEATS_PER_TABLE_MIN, SEATS_PER_TABLE_MAX)
          : null
      allTables.push({ id, name, seatLimit })
    }
    // 桌数上限：超出部分的宾客退回名单（tableId 校验只认保留的桌）
    const keptTables = allTables.slice(0, TABLE_COUNT_MAX)
    const keptTableIds = new Set(keptTables.map((t) => t.id))
    const tables: TableInfo[] =
      keptTables.length > 0
        ? keptTables
        : [{ id: uid('t'), name: defaultTableName(0), seatLimit: null }]

    const seenGuestIds = new Set<string>()
    const guests: Guest[] = []
    for (const g of p.guests) {
      let id = typeof g.id === 'string' && g.id ? g.id : uid('g')
      if (seenGuestIds.has(id)) id = uid('g')
      seenGuestIds.add(id)
      const name =
        typeof g.name === 'string' && g.name.trim()
          ? g.name.trim().slice(0, GUEST_NAME_MAX)
          : '未命名'
      const multiplier = (clamp(Math.round(Number(g.multiplier)) || 1, 1, 3) || 1) as Multiplier
      const tableId =
        typeof g.tableId === 'string' && keptTableIds.has(g.tableId) ? g.tableId : null
      const order = Number.isFinite(Number(g.order)) ? Math.max(0, Math.round(Number(g.order))) : 0
      guests.push({ id, name, multiplier, tableId, order })
    }

    // 按桌压缩 order 为 0..n-1
    for (const t of tables) {
      guests
        .filter((g) => g.tableId === t.id)
        .sort((a, b) => a.order - b.order)
        .forEach((g, i) => (g.order = i))
    }

    // 整体替换（减桌迁移语义由 rebuildTables 统一保证）
    state.guests = guests
    state.tables = []
    state.settings.seatsPerTable = sanitize(
      p.settings.seatsPerTable,
      state.settings.seatsPerTable,
      SEATS_PER_TABLE_MIN,
      SEATS_PER_TABLE_MAX,
    )
    for (const t of tables) state.tables.push(t)
    state.settings.tableCount = state.tables.length
    commitChanged(before)
  }

  /** 一键清空全部数据（M9：带二次确认，见 ArchiveMenu）；可撤销（undo 恢复误清空） */
  function resetAll(): void {
    const before = takeSnapshot()
    state.guests = []
    state.tables = []
    state.settings.seatsPerTable = 10
    rebuildTables(10)
    commitChanged(before)
    saveNow()
  }

  function serialize(): string {
    return JSON.stringify({
      schemaVersion: SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
      settings: { ...state.settings },
      tables: state.tables.map((t) => ({ ...t })),
      guests: state.guests.map((g) => ({ ...g })),
    })
  }

  let lastSaveWarnAt = 0
  function saveNow(): void {
    if (!storage) return
    try {
      storage.setItem(STORAGE_KEY, serialize())
    } catch {
      // 隐私模式 / 配额不足：节流提示（30s 内不重复），避免反复打扰
      const now = Date.now()
      if (now - lastSaveWarnAt > 30_000) {
        lastSaveWarnAt = now
        showToast('本地自动保存失败（隐私模式或存储空间不足），数据仅保留在当前页面', 'warn')
      }
    }
  }

  /** 启动时恢复；区分"无存档"与"存档无效"（无效时由调用方提示，复审 P3） */
  function loadFromStorage(): LoadResult {
    if (!storage) return 'empty'
    try {
      const raw = storage.getItem(STORAGE_KEY)
      if (!raw) return 'empty'
      const parsed: unknown = JSON.parse(raw)
      if (!validateArchive(parsed).ok) return 'invalid'
      applyArchive(parsed)
      return 'loaded'
    } catch {
      return 'invalid'
    }
  }

  let saveTimer: ReturnType<typeof setTimeout> | undefined
  watch(
    state,
    () => {
      clearTimeout(saveTimer)
      saveTimer = setTimeout(saveNow, 250)
    },
    { deep: true },
  )

  /** 页面隐藏/关闭时立即落盘，防后台定时器节流导致刷新丢档 */
  function flushSave(): void {
    clearTimeout(saveTimer)
    saveNow()
  }

  function onVisChange(): void {
    if (document.visibilityState === 'hidden') flushSave()
  }

  if (registerLifecycle && typeof window !== 'undefined') {
    window.addEventListener('pagehide', flushSave)
    document.addEventListener('visibilitychange', onVisChange)
  }

  // 启动恢复是"载入初始数据"而非用户操作：暂停历史记录，保证初始 canUndo === false
  historySuspendDepth++
  const loadResult = loadFromStorage()
  historySuspendDepth--
  if (loadResult === 'invalid') {
    // 存档损坏/版本不符：明确提示而不是静默回退；原始存档仍留在 localStorage（终审 P3 口径）
    showToast('本地存档损坏或版本不符，已按默认状态打开（原存档未覆盖）', 'warn')
  } else if (
    loadResult === 'empty' &&
    storage === null &&
    options.storage === undefined &&
    // node/SSR 环境（无 window）不弹提示，避免污染全局 toast 状态（终审 P3）
    typeof window !== 'undefined'
  ) {
    // 默认存储解析失败（浏览器禁用存储）：降级内存模式并告知（复审 P1-2）
    showToast('浏览器本地存储不可用，数据仅保留在当前页面', 'warn')
  }

  return {
    /* 查询 */
    settings,
    tables,
    guests,
    totalHeadcount,
    assignedHeadcount,
    unassignedHeadcount,
    totalSeats,
    unassignedGuests,
    assignedGuests,
    tableHeadcount,
    guestsOf,
    /* 操作 */
    applySettings,
    canSeat,
    moveGuest,
    addGuest,
    removeGuest,
    renameGuest,
    renameTable,
    setTableSeatLimit,
    cycleMultiplier,
    autoBalance,
    resetAll,
    /* 查询补充 */
    tableSeatLimit,
    customLimitCount,
    /* 撤销/重做（C2） */
    undo,
    redo,
    canUndo,
    canRedo,
    /* 持久化 */
    saveNow,
    serialize,
    validateArchive,
    applyArchive,
  }
}

/** 浏览器单例：全部组件共享同一份状态 */
export const seatingStore = createSeatingStore()
