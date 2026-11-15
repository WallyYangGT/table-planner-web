import { seatingStore } from '../stores/seating'

/**
 * 多存档槽（C6）：本机 localStorage 里的命名存档，独立于自动保存的主档。
 * 槽内容 = 与 JSON 存档完全相同的数据格式（store.serialize()），
 * 载入时复用 validateArchive / applyArchive，安全口径一致。
 * 容量上限 MAX_SLOTS，超限需先删除；配额不足时保存失败由调用方提示。
 */

export const MAX_SLOTS = 8
export const SLOT_NAME_MAX = 20

const INDEX_KEY = 'seating-chart:slots:v1' // 兼容性 key：勿随品牌/重构改名
const SLOT_PREFIX = 'seating-chart:slot:v1:' // 同上

export interface SlotMeta {
  id: string
  name: string
  savedAt: string
  tableCount: number
  guestCount: number
  headcount: number
}

function uid(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

/**
 * 读索引：逐条全字段校验（复审 P2-1），坏条目剔除、重复 id 去重、裁到上限，
 * 保证 ArchiveMenu 渲染拿到的永远是完整合法的 SlotMeta。
 */
function readIndex(): SlotMeta[] {
  try {
    const raw = localStorage.getItem(INDEX_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const seen = new Set<string>()
    const list: SlotMeta[] = []
    for (const m of parsed) {
      if (list.length >= MAX_SLOTS) break
      if (!m || typeof m !== 'object') continue
      const t = m as Partial<SlotMeta>
      if (
        typeof t.id !== 'string' ||
        !t.id ||
        typeof t.name !== 'string' ||
        typeof t.savedAt !== 'string' ||
        !Number.isFinite(Number(t.tableCount)) ||
        !Number.isFinite(Number(t.guestCount)) ||
        !Number.isFinite(Number(t.headcount)) ||
        seen.has(t.id)
      ) {
        continue
      }
      seen.add(t.id)
      list.push({
        id: t.id,
        name: t.name.slice(0, SLOT_NAME_MAX),
        savedAt: t.savedAt,
        tableCount: Math.max(0, Math.round(Number(t.tableCount))),
        guestCount: Math.max(0, Math.round(Number(t.guestCount))),
        headcount: Math.max(0, Math.round(Number(t.headcount))),
      })
    }
    return list
  } catch {
    return []
  }
}

function writeIndex(list: SlotMeta[]): boolean {
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(list))
    return true
  } catch {
    return false
  }
}

export function listSlots(): SlotMeta[] {
  return readIndex()
}

export type SaveSlotResult = { ok: true; meta: SlotMeta } | { ok: false; reason: 'full' | 'error' }

/** 把当前全部数据存入新槽；空名回退默认名「存档 N」 */
export function saveSlot(rawName: string): SaveSlotResult {
  const index = readIndex()
  if (index.length >= MAX_SLOTS) return { ok: false, reason: 'full' }
  const meta: SlotMeta = {
    id: uid(),
    name: rawName.trim().slice(0, SLOT_NAME_MAX) || `存档 ${index.length + 1}`,
    savedAt: new Date().toISOString(),
    tableCount: seatingStore.tables.value.length,
    guestCount: seatingStore.guests.value.length,
    headcount: seatingStore.totalHeadcount.value,
  }
  try {
    localStorage.setItem(SLOT_PREFIX + meta.id, seatingStore.serialize())
  } catch {
    return { ok: false, reason: 'error' }
  }
  if (!writeIndex([meta, ...index])) {
    // 索引写失败：回滚槽内容，避免留下不可见的孤儿槽继续占配额（复审 P2-2）
    try {
      localStorage.removeItem(SLOT_PREFIX + meta.id)
    } catch {
      // 尽力回滚
    }
    return { ok: false, reason: 'error' }
  }
  return { ok: true, meta }
}

export type SlotPayloadResult =
  | { ok: true; payload: unknown }
  | { ok: false; reason: 'missing' | 'error' }

/** 读取槽内容（未校验的原始 JSON，交给 store.validateArchive） */
export function readSlot(id: string): SlotPayloadResult {
  let raw: string | null
  try {
    raw = localStorage.getItem(SLOT_PREFIX + id)
  } catch {
    return { ok: false, reason: 'error' }
  }
  if (!raw) return { ok: false, reason: 'missing' }
  try {
    return { ok: true, payload: JSON.parse(raw) as unknown }
  } catch {
    return { ok: false, reason: 'error' }
  }
}

/** 删除槽；返回 false 表示索引写失败（槽内容已删，但界面列表可能仍显示旧条目） */
export function deleteSlot(id: string): boolean {
  try {
    localStorage.removeItem(SLOT_PREFIX + id)
  } catch {
    // 忽略：索引里删掉后该槽即不可见
  }
  return writeIndex(readIndex().filter((m) => m.id !== id))
}
