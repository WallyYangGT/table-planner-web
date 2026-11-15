<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import TotalHeader from './components/TotalHeader.vue'
import GuestPanel from './components/GuestPanel.vue'
import TableBoard from './components/TableBoard.vue'
import { drag } from './composables/useDrag'
import { toast } from './composables/useToast'
import { seatingStore } from './stores/seating'

/** 撤销/重做快捷键（C2）：输入控件内、拖拽中、弹窗打开时（含焦点不在弹窗内）不拦截背景数据 */
function onKeydown(e: KeyboardEvent): void {
  if (e.isComposing || e.keyCode === 229) return
  if (!(e.ctrlKey || e.metaKey)) return
  const key = e.key.toLowerCase()
  const isUndo = key === 'z' && !e.shiftKey
  const isRedo = (key === 'z' && e.shiftKey) || key === 'y'
  if (!isUndo && !isRedo) return
  const target = e.target as HTMLElement | null
  if (
    target &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable)
  ) {
    return
  }
  // 弹窗打开时无论焦点在哪都不作用于背景（复审 P2-5：焦点在 body 时 target 检查会失效）
  if (document.querySelector('.modal-mask')) return
  if (drag.active) return
  e.preventDefault()
  if (isUndo) seatingStore.undo()
  else seatingStore.redo()
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="app">
    <TotalHeader />
    <main class="workspace">
      <GuestPanel class="workspace__left" />
      <TableBoard class="workspace__right" />
    </main>

    <!-- 拖拽跟随的幽灵卡片（全局唯一） -->
    <Teleport to="body">
      <div
        v-if="drag.active && drag.guest"
        class="drag-ghost"
        :style="{ transform: `translate(${drag.x + 14}px, ${drag.y + 12}px)` }"
        aria-hidden="true"
      >
        <span class="drag-ghost__x">×{{ drag.guest.multiplier }}</span>
        <span class="drag-ghost__name">{{ drag.guest.name }}</span>
      </div>
    </Teleport>

    <!-- 全局轻提示 -->
    <Teleport to="body">
      <Transition name="toast">
        <div
          v-if="toast.visible"
          class="toast"
          :class="`toast--${toast.kind}`"
          role="status"
        >
          {{ toast.message }}
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.app {
  height: 100vh;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.workspace {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 300px 1fr;
  gap: 16px;
  padding: 16px;
}

@media (max-width: 860px) {
  .app {
    height: auto;
    overflow: visible;
  }

  .workspace {
    grid-template-columns: 1fr;
  }
}

/* ---- PC 双列宾客列表（人多了单列看不全）：加宽左栏换取双列，桌区列数随剩余宽度自适应
     （478/538 已为滚动条 gutter 预留宽度，见 GuestPanel 同断点说明） ---- */
@media (min-width: 1200px) {
  .workspace {
    grid-template-columns: 478px 1fr;
  }
}

@media (min-width: 1500px) {
  .workspace {
    grid-template-columns: 538px 1fr;
  }
}

/* ---- 打印视图（C5）：整页铺开，桌区全量输出 ---- */
@media print {
  .app {
    height: auto !important;
    overflow: visible !important;
  }

  .workspace {
    display: block;
    padding: 0;
    gap: 0;
  }
}
</style>
