<script setup lang="ts">
import TotalHeader from './components/TotalHeader.vue'
import GuestPanel from './components/GuestPanel.vue'
import TableBoard from './components/TableBoard.vue'
import { drag } from './composables/useDrag'
import { toast } from './composables/useToast'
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
</style>
