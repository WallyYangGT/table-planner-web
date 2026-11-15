import { seatingStore } from '../stores/seating'

/**
 * 多存档槽（C6）：本机 localStorage 里的命名存档，独立于自动保存的主档。
 * 槽内容 = 与 JSON 存档完全相同的数据格式（store.serialize()），
 * 载入时复用 validateArchive / applyArchive，安全口径一致。
 * 容量上限 MAX_SLOTS，超限需先删除；配额不足时保存失败由调用方提示。
 */

export const MAX_SLOTS = 8
export const SLOT_NAME_MAX = 20

const INDEX_KEY = 'seating-chart:slots:v1'
const SLOT_PREFIX = 'seating-chart:slot:v1:'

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

/** 索引损坏时按空处理（各槽内容仍在，可删后重建） */
function readIndex(): SlotMeta[] {
  try {
    const raw = localStorage.getItem(INDEX_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (m): m is SlotMeta =>
        !!m &&
        typeof m === 'object' &&
        typeof (m as SlotMeta).id === 'string' &&
        typeof (m as SlotMeta).name === 'string',
    )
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
  if (!writeIndex([meta, ...index])) return { ok: false, reason: 'error' }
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

export function deleteSlot(id: string): void {
  try {
    localStorage.removeItem(SLOT_PREFIX + id)
  } catch {
    // 忽略：索引里删掉后该槽即不可见
  }
  writeIndex(readIndex().filter((m) => m.id !== id))
}
