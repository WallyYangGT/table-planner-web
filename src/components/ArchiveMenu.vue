<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { seatingStore } from '../stores/seating'
import { downloadArchive, readArchiveFile } from '../utils/archive'
import {
  MAX_SLOTS,
  SLOT_NAME_MAX,
  deleteSlot,
  listSlots,
  readSlot,
  saveSlot,
  type SlotMeta,
} from '../utils/slots'
import { setBackgroundInert, trapTabKey } from '../utils/focusTrap'
import { formatLocalDateTime } from '../utils/time'
import { showToast } from '../composables/useToast'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const menuEl = ref<HTMLElement | null>(null)
const fileEl = ref<HTMLInputElement | null>(null)
const cancelBtnEl = ref<HTMLButtonElement | null>(null)
const clearCancelBtnEl = ref<HTMLButtonElement | null>(null)
const importModalEl = ref<HTMLElement | null>(null)
const clearModalEl = ref<HTMLElement | null>(null)

const pendingImport = ref<{ payload: unknown; summary: string; source: 'file' | 'slot' } | null>(
  null,
)
const confirmClear = ref(false)

/* ---- 存档槽（C6） ---- */
const slots = ref<SlotMeta[]>([])
const slotName = ref('')
const slotInputEl = ref<HTMLInputElement | null>(null)
const confirmDeleteId = ref<string | null>(null)
let deleteTimer: ReturnType<typeof setTimeout> | undefined

function refreshSlots(): void {
  slots.value = listSlots()
}

function onSaveSlot(): void {
  const res = saveSlot(slotName.value)
  if (!res.ok) {
    showToast(
      res.reason === 'full'
        ? `存档槽已满（${MAX_SLOTS} 个），请先删除旧存档`
        : '保存失败：浏览器存储空间不足',
      'warn',
    )
    return
  }
  slotName.value = ''
  refreshSlots()
  showToast(`已保存到存档槽「${res.meta.name}」`)
}

/** 载入槽：与文件导入共用同一套校验 + 二次确认弹窗 */
function onLoadSlot(id: string): void {
  const res = readSlot(id)
  if (!res.ok) {
    showToast('存档槽数据读取失败，可能已被浏览器清理', 'warn')
    refreshSlots()
    return
  }
  const result = seatingStore.validateArchive(res.payload)
  if (!result.ok) {
    showToast(result.error, 'warn')
    return
  }
  pendingImport.value = { payload: res.payload, summary: result.summary, source: 'slot' }
  nextTick(() => cancelBtnEl.value?.focus())
}

/** 两步删除：失败告警并把焦点放到相邻删除按钮/存档名输入框（复审 P3 焦点回收） */
async function onDeleteSlotClick(slot: SlotMeta): Promise<void> {
  if (confirmDeleteId.value !== slot.id) {
    confirmDeleteId.value = slot.id
    clearTimeout(deleteTimer)
    deleteTimer = setTimeout(() => (confirmDeleteId.value = null), 5000)
    return
  }
  clearTimeout(deleteTimer)
  confirmDeleteId.value = null
  const indexBefore = slots.value.findIndex((s) => s.id === slot.id)
  const ok = deleteSlot(slot.id)
  refreshSlots()
  if (ok) showToast(`已删除存档槽「${slot.name}」`)
  else showToast('删除失败：浏览器存储不可用，条目可能仍在列表中', 'warn')
  await nextTick()
  const deleteBtns = [
    ...(menuEl.value?.querySelectorAll<HTMLButtonElement>(
      '.archive-menu__slot-actions button:nth-child(2)',
    ) ?? []),
  ]
  const target =
    ok && deleteBtns.length > 0
      ? deleteBtns[Math.min(Math.max(indexBefore, 0), deleteBtns.length - 1)]
      : slotInputEl.value
  target?.focus()
}

/** ISO 串按本地时区展示；无效兜底（复审 P2-3） */
function slotTime(iso: string): string {
  return formatLocalDateTime(iso) ?? '—'
}

/* ---- 弹窗 inert 背景（P2-7）：任一确认弹窗打开时挡住主界面 ---- */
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

watch([pendingImport, confirmClear], ([a, b]) => syncInert(!!a || !!b))

watch(
  () => props.open,
  (open) => {
    if (open) {
      document.addEventListener('pointerdown', onDocPointerDown, true)
      window.addEventListener('keydown', onKeydown)
      refreshSlots()
      nextTick(() => menuEl.value?.querySelector<HTMLButtonElement>('button')?.focus())
    } else {
      document.removeEventListener('pointerdown', onDocPointerDown, true)
      window.removeEventListener('keydown', onKeydown)
      pendingImport.value = null
      confirmClear.value = false
      confirmDeleteId.value = null
      clearTimeout(deleteTimer)
    }
  },
)

function onDocPointerDown(ev: PointerEvent): void {
  if (pendingImport.value || confirmClear.value) return // 确认弹窗打开时交给弹窗自己处理
  const t = ev.target as Node
  if (menuEl.value?.contains(t)) return
  if ((ev.target as HTMLElement)?.closest?.('.archive-menu-trigger')) return
  emit('close')
}

function onKeydown(e: KeyboardEvent): void {
  if (e.isComposing || e.keyCode === 229) return
  if (e.key !== 'Escape') return
  e.preventDefault()
  if (confirmClear.value) {
    cancelClear()
  } else if (pendingImport.value) {
    cancelImport()
  } else {
    emit('close')
  }
}

/** Tab 焦点陷阱（P2-7）：确认弹窗打开时焦点锁在弹窗内 */
function onModalKeydown(e: KeyboardEvent, el: HTMLElement | null): void {
  trapTabKey(e, el)
}

function onExport(): void {
  downloadArchive()
  emit('close')
  showToast('存档已导出')
}

function onImportClick(): void {
  fileEl.value?.click()
}

async function onFileChange(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // 允许重复选择同一文件
  if (!file) return
  try {
    const payload = await readArchiveFile(file)
    if (!props.open) return // 等待读取期间菜单已被关闭，丢弃结果
    const result = seatingStore.validateArchive(payload)
    if (!result.ok) {
      showToast(result.error, 'warn')
      emit('close')
      return
    }
    pendingImport.value = { payload, summary: result.summary, source: 'file' }
    nextTick(() => cancelBtnEl.value?.focus())
  } catch {
    if (!props.open) return
    showToast('文件解析失败：不是有效的 JSON', 'warn')
    emit('close')
  }
}

function confirmApply(): void {
  if (!pendingImport.value) return
  seatingStore.applyArchive(pendingImport.value.payload)
  showToast(pendingImport.value.source === 'slot' ? '存档槽已载入' : '存档已导入')
  pendingImport.value = null
  emit('close')
}

function cancelImport(): void {
  pendingImport.value = null
  nextTick(() => menuEl.value?.querySelector<HTMLButtonElement>('button')?.focus())
}

function onClearAllClick(): void {
  confirmClear.value = true
  nextTick(() => clearCancelBtnEl.value?.focus())
}

function doClear(): void {
  seatingStore.resetAll()
  confirmClear.value = false
  emit('close')
  showToast('已清空当前排桌', 'warn')
}

function cancelClear(): void {
  confirmClear.value = false
  nextTick(() => menuEl.value?.querySelector<HTMLButtonElement>('button')?.focus())
}

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocPointerDown, true)
  window.removeEventListener('keydown', onKeydown)
  clearTimeout(deleteTimer)
  syncInert(false)
})
</script>

<template>
  <div v-if="open" ref="menuEl" class="archive-menu" role="dialog" aria-label="存档操作">
    <!-- 多存档槽（C6） -->
    <div class="archive-menu__slots">
      <p class="archive-menu__slots-title">存档槽（本机 {{ slots.length }}/{{ MAX_SLOTS }}）</p>
      <form class="archive-menu__slot-form" @submit.prevent="onSaveSlot">
        <input
          ref="slotInputEl"
          v-model="slotName"
          class="input archive-menu__slot-input"
          type="text"
          :maxlength="SLOT_NAME_MAX"
          placeholder="存档名，如：婚宴彩排"
          aria-label="存档槽名称"
        />
        <button class="btn archive-menu__slot-save" type="submit">保存</button>
      </form>
      <ul v-if="slots.length > 0" class="archive-menu__slot-list">
        <li v-for="s in slots" :key="s.id" class="archive-menu__slot">
          <div class="archive-menu__slot-info">
            <span class="archive-menu__slot-name">{{ s.name }}</span>
            <span class="archive-menu__slot-meta">
              {{ s.tableCount }} 桌 · {{ s.guestCount }} 位（{{ s.headcount }} 人） ·
              {{ slotTime(s.savedAt) }}
            </span>
          </div>
          <div class="archive-menu__slot-actions">
            <button
              class="btn archive-menu__slot-btn"
              :aria-label="`载入存档槽 ${s.name}`"
              @click="onLoadSlot(s.id)"
            >
              载入
            </button>
            <button
              class="btn archive-menu__slot-btn"
              :class="{ 'archive-menu__slot-btn--confirm': confirmDeleteId === s.id }"
              :aria-label="confirmDeleteId === s.id ? `确认删除存档槽 ${s.name}` : `删除存档槽 ${s.name}`"
              @click="onDeleteSlotClick(s)"
            >
              {{ confirmDeleteId === s.id ? '确认？' : '删除' }}
            </button>
          </div>
        </li>
      </ul>
      <p v-else class="archive-menu__slot-empty">暂无存档槽 · 保存后可随时载入</p>
    </div>

    <div class="archive-menu__divider" aria-hidden="true"></div>

    <button class="archive-menu__item" role="button" @click="onExport">
      ⬇ 导出存档（JSON）
    </button>
    <button class="archive-menu__item" role="button" @click="onImportClick">
      📂 导入存档…
    </button>
    <button
      class="archive-menu__item archive-menu__item--danger"
      role="button"
      @click="onClearAllClick"
    >
      🗑 清空当前排桌
    </button>
    <input
      ref="fileEl"
      class="archive-menu__file"
      type="file"
      accept="application/json,.json"
      aria-hidden="true"
      tabindex="-1"
      @change="onFileChange"
    />
  </div>

  <Teleport to="body">
    <div v-if="open && pendingImport" class="modal-mask" @pointerdown.self="cancelImport">
      <div
        ref="importModalEl"
        class="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="import-confirm-title"
        @keydown="onModalKeydown($event, importModalEl)"
      >
        <header class="modal__head">
          <h2 id="import-confirm-title" class="modal__title">确认载入存档？</h2>
        </header>
        <div class="modal__body">
          <p class="modal__text">{{ pendingImport.summary }}</p>
          <p class="modal__warn-text">
            载入将覆盖当前全部数据（宾客、桌位、设置）。建议先「导出存档」备份当前数据。
          </p>
        </div>
        <footer class="modal__foot">
          <button ref="cancelBtnEl" class="btn" type="button" @click="cancelImport">取消</button>
          <button class="btn btn--primary" type="button" @click="confirmApply">确认载入</button>
        </footer>
      </div>
    </div>

    <div v-if="open && confirmClear" class="modal-mask" @pointerdown.self="cancelClear">
      <div
        ref="clearModalEl"
        class="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="clear-confirm-title"
        @keydown="onModalKeydown($event, clearModalEl)"
      >
        <header class="modal__head">
          <h2 id="clear-confirm-title" class="modal__title">确认清空当前排桌？</h2>
        </header>
        <div class="modal__body">
          <p class="modal__text">
            将删除当前全部宾客与桌位数据，恢复为默认 10 桌 × 10 人。命名存档槽不受影响。
          </p>
          <p class="modal__warn-text">可用「撤销」（Ctrl+Z）恢复；建议先「导出存档」备份。</p>
        </div>
        <footer class="modal__foot">
          <button ref="clearCancelBtnEl" class="btn" type="button" @click="cancelClear">
            取消
          </button>
          <button class="btn btn--primary" type="button" @click="doClear">确认清空</button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
/* 菜单变高后允许内部滚动（滚动守卫已区分菜单内滚动，见 onWinScrollOrResize 类似逻辑） */
.archive-menu {
  max-height: min(520px, calc(100dvh - 100px));
  overflow-y: auto;
}

.archive-menu__slots {
  padding: 4px;
}

.archive-menu__slots-title {
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 900;
  letter-spacing: 1px;
  color: var(--brown);
}

.archive-menu__slot-form {
  display: flex;
  gap: 6px;
  margin-bottom: 6px;
}

.archive-menu__slot-input {
  flex: 1;
  min-width: 0;
  padding: 5px 8px;
  font-size: 13px;
}

.archive-menu__slot-save {
  flex: none;
  padding: 5px 10px;
  font-size: 13px;
}

.archive-menu__slot-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.archive-menu__slot {
  padding: 6px;
  background: var(--cream);
  border: 2px solid var(--ink);
  border-radius: var(--radius);
}

.archive-menu__slot-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 6px;
}

.archive-menu__slot-name {
  font-size: 13px;
  font-weight: 800;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.archive-menu__slot-meta {
  font-size: 11px;
  font-weight: 700;
  color: var(--brown);
}

.archive-menu__slot-actions {
  display: flex;
  gap: 6px;
}

.archive-menu__slot-btn {
  flex: 1;
  padding: 4px 8px;
  font-size: 12px;
}

.archive-menu__slot-btn--confirm {
  background: var(--brick);
  color: var(--cream);
  font-weight: 900;
}

.archive-menu__slot-btn--confirm:hover {
  background: var(--brick);
}

.archive-menu__slot-empty {
  padding: 6px 2px;
  font-size: 11px;
  font-weight: 700;
  color: var(--brown);
}

.archive-menu__divider {
  margin: 6px 4px;
  border-top: 2px dashed var(--sand);
}
</style>
