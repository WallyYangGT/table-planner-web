<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import {
  SEATS_PER_TABLE_MAX,
  SEATS_PER_TABLE_MIN,
  TABLE_COUNT_MAX,
  TABLE_COUNT_MIN,
  seatingStore,
} from '../stores/seating'
import { setBackgroundInert, trapTabKey } from '../utils/focusTrap'
import { showToast } from '../composables/useToast'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const { tables, guests, totalHeadcount, applySettings, tableHeadcount, settings } = seatingStore

const draft = reactive({ tableCount: 10, seatsPerTable: 10 })
const tableCountInput = ref<HTMLInputElement | null>(null)
const dialogEl = ref<HTMLElement | null>(null)

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function fallbackOf(field: 'tableCount' | 'seatsPerTable'): number {
  return field === 'tableCount' ? tables.value.length : settings.value.seatsPerTable
}

function rangeOf(field: 'tableCount' | 'seatsPerTable'): [number, number] {
  return field === 'tableCount'
    ? [TABLE_COUNT_MIN, TABLE_COUNT_MAX]
    : [SEATS_PER_TABLE_MIN, SEATS_PER_TABLE_MAX]
}

/** 弹窗打开时挡住主界面（P2-7 inert），卸载/关闭时释放 */
let inertHeld = false
function syncInert(active: boolean): void {
  if (active && !inertHeld) {
    setBackgroundInert(true)
    inertHeld = true
  } else if (!active && inertHeld) {
    setBackgroundInert(false)
    inertHeld = false
  }
}

watch(
  () => props.open,
  (open) => {
    syncInert(open)
    if (open) {
      draft.tableCount = tables.value.length
      draft.seatsPerTable = settings.value.seatsPerTable
      window.addEventListener('keydown', onKeydown)
      nextTick(() => tableCountInput.value?.focus())
    } else {
      window.removeEventListener('keydown', onKeydown)
    }
  },
)

function onKeydown(e: KeyboardEvent): void {
  if (e.isComposing || e.keyCode === 229) return
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
  }
}

/** Tab 焦点陷阱（P2-7）：焦点锁在弹窗内 */
function onDialogKeydown(e: KeyboardEvent): void {
  trapTabKey(e, dialogEl.value)
}

function step(field: 'tableCount' | 'seatsPerTable', delta: number): void {
  const [min, max] = rangeOf(field)
  const current = Number.isFinite(Number(draft[field])) ? Number(draft[field]) : fallbackOf(field)
  draft[field] = clamp(Math.round(current) + delta, min, max)
}

function sanitizeDraft(field: 'tableCount' | 'seatsPerTable'): void {
  const [min, max] = rangeOf(field)
  const raw = draft[field] as number | string | null
  if (raw === null || (typeof raw === 'string' && raw.trim() === '')) {
    draft[field] = fallbackOf(field)
    return
  }
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n)) {
    draft[field] = fallbackOf(field)
    return
  }
  draft[field] = clamp(Math.round(n), min, max)
}

/** 预览与应用使用同一套净化后的草稿值，保证"所见即所应用"；判空口径与 store.sanitize 一致 */
const effTableCount = computed(() => {
  const raw = draft.tableCount as number | string | null
  if (raw === null || (typeof raw === 'string' && raw.trim() === '')) return tables.value.length
  const n = Number(raw)
  if (!Number.isFinite(n)) return tables.value.length
  return clamp(Math.round(n), TABLE_COUNT_MIN, TABLE_COUNT_MAX)
})

const effSeats = computed(() => {
  const raw = draft.seatsPerTable as number | string | null
  if (raw === null || (typeof raw === 'string' && raw.trim() === '')) return settings.value.seatsPerTable
  const n = Number(raw)
  if (!Number.isFinite(n)) return settings.value.seatsPerTable
  return clamp(Math.round(n), SEATS_PER_TABLE_MIN, SEATS_PER_TABLE_MAX)
})

/** 应用后将被退回名单的宾客（模拟减桌迁移，绝不静默丢数据） */
const shrinkInfo = computed(() => {
  if (effTableCount.value >= tables.value.length) return { count: 0, heads: 0 }
  const removedIds = new Set(tables.value.slice(effTableCount.value).map((t) => t.id))
  let count = 0
  let heads = 0
  for (const g of guests.value) {
    if (g.tableId && removedIds.has(g.tableId)) {
      count++
      heads += g.multiplier
    }
  }
  return { count, heads }
})

/** 应用后将会超员的桌数（按各桌生效上限判断：独立上限的桌不随全局变化；保留现状并标红，不自动移出） */
const overflowTables = computed(() => {
  let count = 0
  for (const t of tables.value.slice(0, effTableCount.value)) {
    if (tableHeadcount(t.id) > (t.seatLimit ?? effSeats.value)) count++
  }
  return count
})

/** 应用后保留的桌（减桌投影）：独立上限在预览中保持不变 */
const keptTables = computed(() => tables.value.slice(0, Math.min(effTableCount.value, tables.value.length)))

/** 预览总座位 = 保留桌 Σ(独立上限 ?? 草稿全局) + 新增桌 × 草稿全局（复审 P1-1：漏算独立上限） */
const previewSeats = computed(() => {
  const keptSeats = keptTables.value.reduce(
    (sum, t) => sum + (t.seatLimit ?? effSeats.value),
    0,
  )
  const added = Math.max(0, effTableCount.value - tables.value.length) * effSeats.value
  return keptSeats + added
})

/** 预览中"独立上限"桌数按保留桌投影，减桌时不把将移除的桌计入 */
const previewCustomCount = computed(
  () => keptTables.value.filter((t) => t.seatLimit !== null).length,
)
const seatsShortage = computed(() => previewSeats.value < totalHeadcount.value)

function apply(): void {
  const { count, heads } = shrinkInfo.value
  applySettings({ tableCount: effTableCount.value, seatsPerTable: effSeats.value })
  if (count > 0) showToast(`设置已应用，${count} 位宾客（${heads} 人）退回名单`, 'warn')
  else showToast('设置已应用')
  emit('close')
}

function onCancel(): void {
  emit('close')
}

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  syncInert(false)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="modal-mask" @pointerdown.self="onCancel">
      <div
        ref="dialogEl"
        class="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
        @keydown="onDialogKeydown"
      >
        <header class="modal__head">
          <h2 id="settings-dialog-title" class="modal__title">排桌设置</h2>
          <button class="modal__close" aria-label="关闭设置" @click="onCancel">✕</button>
        </header>

        <div class="modal__body">
          <div class="setting-row">
            <label class="setting-row__label" for="setting-tables">桌数</label>
            <div class="stepper">
              <button
                class="stepper__btn"
                type="button"
                aria-label="减少一桌"
                :disabled="draft.tableCount <= TABLE_COUNT_MIN"
                @click="step('tableCount', -1)"
              >
                −
              </button>
              <input
                id="setting-tables"
                ref="tableCountInput"
                v-model.number="draft.tableCount"
                class="input stepper__input"
                type="number"
                :min="TABLE_COUNT_MIN"
                :max="TABLE_COUNT_MAX"
                @change="sanitizeDraft('tableCount')"
              />
              <button
                class="stepper__btn"
                type="button"
                aria-label="增加一桌"
                :disabled="draft.tableCount >= TABLE_COUNT_MAX"
                @click="step('tableCount', 1)"
              >
                ＋
              </button>
            </div>
          </div>

          <div class="setting-row">
            <label class="setting-row__label" for="setting-seats">默认每桌人数</label>
            <div class="stepper">
              <button
                class="stepper__btn"
                type="button"
                aria-label="减少每桌人数"
                :disabled="draft.seatsPerTable <= SEATS_PER_TABLE_MIN"
                @click="step('seatsPerTable', -1)"
              >
                −
              </button>
              <input
                id="setting-seats"
                v-model.number="draft.seatsPerTable"
                class="input stepper__input"
                type="number"
                :min="SEATS_PER_TABLE_MIN"
                :max="SEATS_PER_TABLE_MAX"
                @change="sanitizeDraft('seatsPerTable')"
              />
              <button
                class="stepper__btn"
                type="button"
                aria-label="增加每桌人数"
                :disabled="draft.seatsPerTable >= SEATS_PER_TABLE_MAX"
                @click="step('seatsPerTable', 1)"
              >
                ＋
              </button>
            </div>
          </div>

          <ul class="modal__preview">
            <li>总座位：<strong>{{ previewSeats }}</strong></li>
            <li>总人数：<strong>{{ totalHeadcount }}</strong></li>
            <li v-if="seatsShortage" class="modal__preview-warn">
              ⚠ 总座位少于总人数，请增加桌数或调整各桌上限
            </li>
            <li v-if="shrinkInfo.count > 0" class="modal__preview-warn">
              应用后 {{ shrinkInfo.count }} 位宾客（{{ shrinkInfo.heads }} 人）将退回名单（不会丢失）
            </li>
            <li v-if="overflowTables > 0" class="modal__preview-warn">
              {{ overflowTables }} 桌将超员（保留现状并标红，不会自动移出宾客）
            </li>
            <li v-if="previewCustomCount > 0">
              {{ previewCustomCount }} 桌使用独立上限，调整全局不影响它们
            </li>
          </ul>
        </div>

        <footer class="modal__foot">
          <button class="btn" type="button" @click="onCancel">取消</button>
          <button class="btn btn--primary" type="button" @click="apply">应用</button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
