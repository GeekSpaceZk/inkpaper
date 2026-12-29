# 知页 InkPaper

<p align="center">
  <img src="./src-tauri/icons/icon.png" alt="知页 InkPaper" width="112" />
</p>

<p align="center">
  温润纸感、所见即所得的桌面级 Markdown 编辑器（基于 Tauri v2 + React 19 + Tiptap 3）
</p>

<p align="center">
  中文 | <a href="./README_EN.md">English</a>
</p>

---

## 功能特性

- **所见即所得编辑**：基于 Tiptap 3 与 ProseMirror 的即时渲染体验，支持标题、列表、任务清单、表格、高亮、引用、下划线、链接及排版增强。
- **斜杠命令与块操作**：内置 `/` 斜杠命令菜单与块级拖拽/操作菜单，快速插入和调整内容块。
- **公式、图表与代码**：
  - **KaTeX**：支持行内公式与块级公式实时渲染。
  - **Mermaid**：支持流程图、时序图等图表块实时预览。
  - **代码高亮**：基于 `lowlight` 的多语言代码块高亮。
- **本地工作区与多标签管理**：
  - 打开本地文件夹或单个 Markdown 文件，支持新建、重命名、删除文件与文件夹。
  - 无边框窗口与自定义窗口控制，关闭时自动检测未保存修改并提示确认。
  - Rust 后端对文件读写范围做作用域校验，确保安全访问工作区目录。
- **本地图片支持**：支持粘贴并保存图片到本地，自动通过 Rust 后端读取与渲染。
- **悬浮大纲与字数统计**：提供文章结构大纲导航与阅读指标统计。
- **批注面板**：支持 Markdown 格式的内容批注与浏览。
- **AI 写作助手**：内置 AI 助手抽屉，通过 Rust 后端（`reqwest` + `tokio`）流式请求并支持随时中止；兼容 OpenAI 协议与 Anthropic 协议接口，并提供连通性测试。
- **打印预览与导出**：
  - 支持打印预览。
  - 支持导出独立 HTML 文件。
  - 支持复制富文本到剪贴板。

## 技术栈

- **桌面端框架**：Tauri v2（Rust, `tauri-plugin-dialog`, `tauri-plugin-opener`, `tokio`, `reqwest`）
- **前端框架**：React 19 + TypeScript + Vite 8 + Tailwind CSS v4
- **编辑器与渲染**：Tiptap 3、KaTeX、Mermaid 13、lowlight、marked、turndown（含 GFM 插件）、DOMPurify
- **图标**：lucide-react

## 环境要求

- [Node.js](https://nodejs.org/)（建议使用 LTS 版本）
- [Rust 工具链](https://www.rust-lang.org/tools/install)（`rustc` / `cargo`）
- Windows 平台需安装 [Tauri v2 前置依赖](https://v2.tauri.app/start/prerequisites/)（MSVC Build Tools 与 WebView2）

## 开发与构建

```bash
# 安装依赖
npm install

# 仅启动前端开发服务器（http://localhost:1420）
npm run dev

# 启动 Tauri 桌面端开发模式
npm run tauri dev

# 类型检查
npm run lint

# 构建前端产物
npm run build

# 打包桌面端应用（Windows NSIS 安装包，支持简体中文与英文）
npm run tauri build
```

## 目录结构

```text
inkpaper/
├── public/                 # 前端静态资源（含 favicon icon.png）
├── src/
│   ├── assets/             # 内置示例图片等资源
│   ├── components/         # 侧边栏、大纲、批注、设置、打印预览、AI 助手等组件
│   │   └── editor/         # Tiptap 编辑器、扩展、斜杠菜单、块菜单及自定义 NodeView
│   ├── lib/                # Markdown 转换、导出、图片存储、统计、Tauri 桥接等工具
│   ├── App.tsx             # 应用主界面
│   └── main.tsx            # 前端入口
├── src-tauri/
│   ├── capabilities/       # Tauri v2 权限配置
│   ├── icons/              # 应用图标（png / ico）
│   ├── src/
│   │   ├── lib.rs          # Rust 命令（文件 IO、图片读写、窗口控制、AI 流式请求）
│   │   └── main.rs         # 桌面端入口
│   ├── Cargo.toml          # Rust 依赖配置
│   └── tauri.conf.json     # Tauri 应用与打包配置
├── icon.png                # 原始应用图标
├── index.html              # HTML 入口
├── package.json            # 前端依赖与脚本
└── vite.config.ts          # Vite 配置
```
