# AGENTS.md — 瓦砾的座次排序表（table-planner / Wally's table planner）

> 供 AI 代理 / 新协作者快速上手的项目速览。用户向说明见 [README.md](./README.md)（需求与决策记录为维护者内部文档，不入库）。

## 1. 项目基本信息

| 项 | 内容 |
| --- | --- |
| 项目 | 宴会座次排布纯前端工具：宾客 ×1–×3 标记、拖拽分桌、容量拦截、CSV 座次表导出、打印视图、多存档槽 |
| 技术栈 | Vite 7 · Vue 3.5（`<script setup>`）· TypeScript 5.8 · 手写 CSS（复古平面野兽风暖色）· Vitest 5 |
| Node 要求 | `^20.19.0 \|\| >=22.12.0`（Vite 7 引擎要求） |
| 当前版本 | 最新 tag v1.1.0（tag：`v0.1.0-m1` / `v0.2.0` / `v1.0.0` / `v1.1.0`）；tag 之后允许有未打 tag 的增量提交，HEAD 可领先最新 tag，发布时再统一打 tag |
| 仓库 | 主干 `main`；开源远程 `git@github.com:WallyYangGT/table-planner-web.git`（公开仓库，MIT） |
| 关键约束 | 纯前端无后端、无网络请求；数据只存浏览器 localStorage；宾客名单属隐私，不得外传 |

## 2. 常用命令

```bash
npm ci            # 按锁文件精确复装（推荐）
npm run dev       # 开发服务器 http://localhost:5173
npm run build     # vue-tsc 类型检查 + vite 构建（提交前必须通过）
npm run preview   # 预览构建产物
npm test          # Vitest 核心规则 50 例（提交前必须全绿）
```

## 3. 目录结构（关键文件）

```
table-planner-web/     # 开源仓库根（本地目录名仍为 seating-chart）
├─ README.md            # 用户向说明
├─ AGENTS.md            # 本文件
├─ vite.config.ts       # base:'./'（任意静态路径可部署）+ vitest 配置
├─ tests/               # csv.spec.ts / store.spec.ts（node 环境 + mock storage）
└─ src/
   ├─ stores/seating.ts # 核心：createSeatingStore 工厂 + 模块级单例 seatingStore
   ├─ composables/      # useDrag（自研指针拖拽）/ useToast
   ├─ utils/            # csv（导出）/ archive（JSON 存档）/ slots（存档槽）/ focusTrap / time
   ├─ components/       # TotalHeader / GuestPanel / GuestCard / TableBoard / TableCard
   │                    # / SettingsDialog / ArchiveMenu / HeaderActions
   └─ styles/theme.css  # 色板变量 + 野兽风基础件 + 打印/动效偏好全局规则
```

## 4. 架构硬约定（改代码前必读）

- **状态唯一入口**：`src/stores/seating.ts` 模块级单例；组件不得直接改 `settings`（只读快照），写操作一律走 store API（`applySettings / moveGuest / addGuest / …`）。
- **容量规则**：跨桌 `桌内人数(Σ倍数) + multiplier ≤ 该桌生效上限`；生效上限 = `table.seatLimit ?? settings.seatsPerTable`（C4，主桌等可独立设 1–20）；非法落点在 store 层拒绝；超员桌保留现状标红，绝不静默移出/丢弃宾客；全局 seatsPerTable 调整不清除独立上限。
- **拖拽**：自研 useDrag（Pointer Events，触屏长按 250ms），落点统一走 `store.moveGuest`；勿引入 HTML5 DnD / vuedraggable（vuedraggable.next 与只读 store 的 v-model 冲突且已停维护，M2 决策弃用）。
- **持久化**：主档 key `seating-chart:v1`，槽索引 `seating-chart:slots:v1`，槽内容 `seating-chart:slot:v1:<id>`；**key 前缀是兼容性命名，不随品牌改名**（改了会丢老用户数据）。schemaVersion=**2**（v2=TableInfo.seatLimit，validateArchive 兼容导入 v1 并在保存时升级），字段变更需按同模式加版本分支。导出文件名前缀（座次存档_/座次表_）同样保持稳定。
- **无障碍**：弹窗必须带焦点陷阱 + inert + aria-labelledby（utils/focusTrap）；图标按钮必须有 aria-label；删除类操作两步确认。
- **CSV**：UTF-8 BOM + CRLF、RFC 4180 转义、`= + - @ \t` 开头防公式注入前缀 `'`；行数 = max(各桌生效上限，最大桌人数, 1)，超员桌不截断。
- **编号图例**：C1/C2/C4、M9/M10 等为内部需求编号，M1–M5 为里程碑编号（两组有重叠，按上下文区分）；仅用于追溯，无外部含义。

## 5. Git 提交规范（Conventional Commits）

- 主干 `main` 直接提交（个人项目不开分支流）；**一个功能点一个提交**，里程碑/发布打 tag。
- 类型：`feat / fix / docs / style / refactor / test / chore`，scope 可选（如 `feat(guest): …`）；消息用中文描述要点。
- 示例：`feat(m4): CSV座次表导出(M10)、一键分桌(C1)…`、`fix(review): 复审修复——…`、`chore(release): 版本 1.0.0`。
- 每次功能性更新完成后**必须过 code-reviewer 审查**：修完 P0/P1 后把修复结果发回原审查会话，拿到"可合并"结论才算闭环。
- 历史标签现状：tag 按里程碑打（v0.1.0-m1 → v0.2.0 → v1.0.0）；tag 后的小改动直接跟随下一个 tag，不必逐个补 tag。

## 6. 部署

| 项 | 内容 |
| --- | --- |
| **部署目录** | `D:/static-site/table-planner` |
| 产物 | `dist/`（`index.html` + `favicon.svg` + `assets/`），`base:'./'` 相对路径，任意静态服务器/子路径可用 |
| 更新流程 | **先清空部署目录再复制**（合并复制会残留上一次的旧 hash 资源，导致后续 `diff` 校验必然非零），最后 `diff -r` 校验应零差异 |
| 注意 | 部署目录不做版本管理，覆盖即发布；localStorage 数据按"协议+站点+端口"隔离，换域名数据不跟随 |

```bash
# 一条龙（在仓库根执行；rm 前先确认目标路径无误）
npm run build
rm -rf "D:/static-site/table-planner" && mkdir -p "D:/static-site/table-planner"
cp -r dist/. "D:/static-site/table-planner/"
diff -r dist "D:/static-site/table-planner"   # 无输出=发布成功；有 Only in 差异=残留未清
```

## 7. 已知坑

- **CSV**：必须 BOM + CRLF，否则 Windows Excel 中文乱码。
- **localStorage**：读写全部 try/catch（隐私模式/禁存储 getter 会抛 SecurityError，已兜底内存模式）；自动保存防抖 250ms + pagehide/visibilitychange 立即落盘（后台节流丢档教训）。
- **自动化测试环境**：ZCode 内嵌浏览器无 OS 焦点时真实键鼠事件不投递——用 `requestSubmit` / `evaluate(el=>el.click())` / 合成 PointerEvent 替代；打印与存储注入场景用 CDP。属环境限制，不是应用 bug。
- **Vue scoped**：父组件样式够不到子组件内部（打印隐藏 `.guest__icon` 踩过）——跨组件覆盖放 theme.css 全局（必要时 `!important` 压子组件 nowrap）或用 `:deep()`。
- **pc 布局**：≥1200px 左栏 478px 双列宾客列表、≥1500px 538px（宽度已预留滚动条 gutter，`scrollbar-gutter: stable`）；**1200px 断点在 App.vue（workspace 列宽）与 GuestPanel.vue（列表两列）各出现一次，两处必须同步修改**，否则会出现"窄栏两列/宽栏单列"；改动时同步检查桌区 auto-fill 列数。双列窄卡按"姓名 ≤6 字"假设收紧（13px 字号、行高约 39px）：滚动状态下 1200 档姓名可用约 83px（7 字起省略）、1500 档约 114px（9 字起省略），超长省略号+悬停全名——若放宽字数假设需同步重算内距/间距。列表收缩为内容高度（"已安排"折叠区紧跟其后），超出面板时列表滚动、折叠区钉底。
