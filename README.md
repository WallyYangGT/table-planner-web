# 坐次排序表（seating-chart）

宴会座次排布小工具：左侧宾客名单（×1/×2/×3 代表一家几口），右侧拖拽分桌，实时人数统计，最终可导出 CSV 座次表。纯前端，数据保存在浏览器本地。

技术栈：Vite · Vue 3 · TypeScript · SortableJS（vuedraggable.next，M2 引入）

## 环境

Node.js `^20.19.0 || >=22.12.0`（Vite 7 引擎要求）

## 开发

```bash
npm install        # 推荐 npm ci，按 package-lock 精确复装
npm run dev       # 本地开发 http://localhost:5173
npm run build     # 类型检查 + 构建
npm run preview   # 预览构建产物
```

## 进度（详见 项目书.md）

- [x] M1 骨架：三段式布局 / 宾客增删改 / ×1–×3 标记 / 顶部统计 / 桌位静态展示
- [x] M2 拖拽：左→桌 / 桌→桌 / 桌内排序 / 容量拦截与满桌警示 / 拖回名单 / 触屏长按 / 移桌菜单 / 已安排折叠区
- [x] M3 设置与持久化：桌数·每桌人数设置弹窗 / localStorage 自动保存 / 存档导出导入 / 桌名编辑 / 座位格 / 搜索过滤
- [ ] M4 CSV 座次表导出（含剩余 Could：自动均分 / 撤销重做 / 打印视图 / 多存档槽）
- [ ] M5 视觉打磨与收尾
