<script setup lang="ts">
import TotalHeader from './components/TotalHeader.vue'
import GuestPanel from './components/GuestPanel.vue'
import TableBoard from './components/TableBoard.vue'
</script>

<template>
  <div class="app">
    <TotalHeader />
    <main class="workspace">
      <GuestPanel class="workspace__left" />
      <TableBoard class="workspace__right" />
    </main>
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
