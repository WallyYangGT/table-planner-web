import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

// base: './' 使构建产物可从任意路径/静态服务器打开
export default defineConfig({
  base: './',
  plugins: [vue()],
  // Vitest（M5）：核心规则测试跑在 node 环境，store 工厂注入 mock storage，无需 DOM
  test: {
    environment: 'node',
    include: ['tests/**/*.spec.ts'],
  },
})
