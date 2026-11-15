<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { seatingStore } from '../stores/seating'
import { downloadArchive, readArchiveFile } from '../utils/archive'
import { showToast } from '../composables/useToast'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const menuEl = ref<HTMLElement | null>(null)
const fileEl = ref<HTMLInputElement | null>(null)
const cancelBtnEl = ref<HTMLButtonElement | null>(null)

const pendingImport = ref<{ payload: unknown; summary: string } | null>(null)

watch(
  () => props.open,
  (open) => {
    if (open) {
      document.addEventListener('pointerdown', onDocPointerDown, true)
      window.addEventListener('keydown', onKeydown)
      nextTick(() => menuEl.value?.querySelector<HTMLButtonElement>('button')?.focus())
    } else {
      document.removeEventListener('pointerdown', onDocPointerDown, true)
      window.removeEventListener('keydown', onKeydown)
      pendingImport.value = null
    }
  },
)

function onDocPointerDown(ev: PointerEvent): void {
  if (pendingImport.value) return // 确认弹窗打开时交给弹窗自己处理
  const t = ev.target as Node
  if (menuEl.value?.contains(t)) return
  if ((ev.target as HTMLElement)?.closest?.('.archive-menu-trigger')) return
  emit('close')
}

function onKeydown(e: KeyboardEvent): void {
  if (e.isComposing || e.keyCode === 229) return
  if (e.key !== 'Escape') return
  e.preventDefault()
  if (pendingImport.value) {
    pendingImport.value = null
  } else {
    emit('close')
  }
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
    const result = seatingStore.validateArchive(payload)
    if (!result.ok) {
      showToast(result.error, 'warn')
      emit('close')
      return
    }
    pendingImport.value = { payload, summary: result.summary }
    nextTick(() => cancelBtnEl.value?.focus())
  } catch {
    showToast('文件解析失败：不是有效的 JSON', 'warn')
    emit('close')
  }
}

function confirmApply(): void {
  if (!pendingImport.value) return
  seatingStore.applyArchive(pendingImport.value.payload)
  showToast('存档已导入')
  pendingImport.value = null
  emit('close')
}

function cancelImport(): void {
  pendingImport.value = null
  emit('close')
}

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocPointerDown, true)
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div v-if="open" ref="menuEl" class="archive-menu" role="menu">
    <button class="archive-menu__item" role="menuitem" @click="onExport">
      ⬇ 导出存档（JSON）
    </button>
    <button class="archive-menu__item" role="menuitem" @click="onImportClick">
      📂 导入存档…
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
    <div v-if="pendingImport" class="modal-mask" @pointerdown.self="cancelImport">
      <div class="modal" role="alertdialog" aria-modal="true" aria-label="确认导入存档">
        <header class="modal__head">
          <h2 class="modal__title">确认导入存档？</h2>
        </header>
        <div class="modal__body">
          <p class="modal__text">{{ pendingImport.summary }}</p>
          <p class="modal__warn-text">
            导入将覆盖当前全部数据（宾客、桌位、设置）。建议先「导出存档」备份当前数据。
          </p>
        </div>
        <footer class="modal__foot">
          <button ref="cancelBtnEl" class="btn" type="button" @click="cancelImport">取消</button>
          <button class="btn btn--primary" type="button" @click="confirmApply">确认导入</button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
