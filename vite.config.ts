import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// base: './' 使构建产物可从任意路径/静态服务器打开
export default defineConfig({
  base: './',
  plugins: [vue()],
})
