<script setup lang="ts">
import { nextTick, ref } from 'vue'
import SettingsDialog from './SettingsDialog.vue'
import ArchiveMenu from './ArchiveMenu.vue'
import { seatingStore } from '../stores/seating'
import { buildSeatingCsv, downloadCsv } from '../utils/csv'
import { showToast } from '../composables/useToast'

const { undo, redo, canUndo, canRedo, tables, guests, settings } = seatingStore

const settingsOpen = ref(false)
const archiveOpen = ref(false)
const settingsBtn = ref<HTMLButtonElement | null>(null)
const archiveBtn = ref<HTMLButtonElement | null>(null)

function closeSettings(): void {
  settingsOpen.value = false
  nextTick(() => settingsBtn.value?.focus())
}

function closeArchive(): void {
  archiveOpen.value = false
  nextTick(() => archiveBtn.value?.focus())
}

/** CSV 座次表导出（M10）：无已安排宾客时不导出；有未安排宾客时提示已跳过 */
function onExportCsv(): void {
  const result = buildSeatingCsv({
    tables: tables.value,
    guests: guests.value,
    seatsPerTable: settings.value.seatsPerTable,
  })
  if (result.assignedHeads === 0) {
    showToast('还没有已安排的宾客，先拖拽分桌再导出', 'warn')
    return
  }
  downloadCsv(result.content)
  showToast(
    result.unassignedGuests > 0
      ? `CSV 已导出；${result.unassignedGuests} 位宾客（${result.unassignedHeads} 人）未安排，未包含`
      : `CSV 座次表已导出（${result.assignedHeads} 人）`,
    result.unassignedGuests > 0 ? 'warn' : 'info',
  )
}

/** 打印视图（C5）：@media print 样式负责版面，这里只触发系统打印 */
function onPrint(): void {
  window.print()
}
</script>

<template>
  <div class="header-actions">
    <button
      class="btn header-actions__icon"
      :disabled="!canUndo"
      title="撤销（Ctrl+Z）"
      aria-label="撤销上一步"
      @click="undo()"
    >
      ↶
    </button>
    <button
      class="btn header-actions__icon"
      :disabled="!canRedo"
      title="重做（Ctrl+Y）"
      aria-label="重做"
      @click="redo()"
    >
      ↷
    </button>
    <button class="btn" title="打印座次表" @click="onPrint">🖨 打印</button>
    <button class="btn" title="导出 CSV 座次表" @click="onExportCsv">⬇ CSV</button>
    <button
      ref="settingsBtn"
      class="btn"
      aria-haspopup="dialog"
      :aria-expanded="settingsOpen"
      @click="settingsOpen = true"
    >
      ⚙ 设置
    </button>
    <div class="header-actions__archive">
      <button
        ref="archiveBtn"
        class="btn archive-menu-trigger"
        aria-haspopup="dialog"
        :aria-expanded="archiveOpen"
        @click="archiveOpen = !archiveOpen"
      >
        💾 存档 ▾
      </button>
      <ArchiveMenu :open="archiveOpen" @close="closeArchive" />
    </div>
    <SettingsDialog :open="settingsOpen" @close="closeSettings" />
  </div>
</template>
