<script setup lang="ts">
import { ref } from 'vue'
import SettingsDialog from './SettingsDialog.vue'
import ArchiveMenu from './ArchiveMenu.vue'

const settingsOpen = ref(false)
const archiveOpen = ref(false)
</script>

<template>
  <div class="header-actions">
    <button class="btn" aria-haspopup="dialog" @click="settingsOpen = true">⚙ 设置</button>
    <div class="header-actions__archive">
      <button
        class="btn archive-menu-trigger"
        aria-haspopup="menu"
        :aria-expanded="archiveOpen"
        @click="archiveOpen = !archiveOpen"
      >
        💾 存档 ▾
      </button>
      <ArchiveMenu :open="archiveOpen" @close="archiveOpen = false" />
    </div>
    <SettingsDialog :open="settingsOpen" @close="settingsOpen = false" />
  </div>
</template>
