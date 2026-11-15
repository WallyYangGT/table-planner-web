<script setup lang="ts">
import { nextTick, ref } from 'vue'
import SettingsDialog from './SettingsDialog.vue'
import ArchiveMenu from './ArchiveMenu.vue'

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
</script>

<template>
  <div class="header-actions">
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
        aria-haspopup="menu"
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
