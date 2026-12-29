# InkPaper (知页)

<p align="center">
  <img src="./src-tauri/icons/icon.png" alt="InkPaper" width="112" />
</p>

<p align="center">
  A warm, paper-like WYSIWYG desktop Markdown editor built with Tauri v2, React 19, and Tiptap 3.
</p>

<p align="center">
  <a href="./README.md">中文</a> | English
</p>

---

## Features

- **WYSIWYG Editing**: Instant Markdown rendering powered by Tiptap 3 and ProseMirror, supporting headings, lists, task lists, tables, highlights, blockquotes, underline, links, and typography enhancements.
- **Slash Commands & Block Controls**: Built-in `/` slash command menu and block drag/action menu to quickly insert and reorganize blocks.
- **Math, Diagrams & Code**:
  - **KaTeX**: Real-time rendering for both inline and block math formulas.
  - **Mermaid**: Live preview for flowcharts, sequence diagrams, and other Mermaid diagrams.
  - **Syntax Highlighting**: Multi-language code blocks powered by `lowlight`.
- **Local Workspace & Multi-Tab Management**:
  - Open local folders or individual Markdown files; create, rename, and delete files and folders.
  - Frameless window with custom window controls and unsaved-change confirmation on close.
  - Scoped filesystem access validation in the Rust backend to keep workspace I/O safe.
- **Local Image Support**: Paste and save images locally, then read and render them via the Rust backend.
- **Floating Outline & Metrics**: Document outline navigation and reading/word count metrics.
- **Annotations Panel**: View and manage Markdown-formatted annotations.
- **AI Writing Assistant**: Built-in AI assistant drawer with streaming responses and abort support via the Rust backend (`reqwest` + `tokio`), compatible with OpenAI and Anthropic endpoints, including connection testing.
- **Print Preview & Export**:
  - Built-in print preview.
  - Export to standalone HTML files.
  - Copy rich text directly to the clipboard.

## Tech Stack

- **Desktop Framework**: Tauri v2 (Rust, `tauri-plugin-dialog`, `tauri-plugin-opener`, `tokio`, `reqwest`)
- **Frontend**: React 19 + TypeScript + Vite 8 + Tailwind CSS v4
- **Editor & Rendering**: Tiptap 3, KaTeX, Mermaid 13, lowlight, marked, turndown (with GFM plugin), DOMPurify
- **Icons**: lucide-react

## Prerequisites

- [Node.js](https://nodejs.org/) (LTS recommended)
- [Rust Toolchain](https://www.rust-lang.org/tools/install) (`rustc` / `cargo`)
- On Windows, install the [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/) (MSVC Build Tools and WebView2)

## Development & Build

```bash
# Install dependencies
npm install

# Start frontend dev server only (http://localhost:1420)
npm run dev

# Start Tauri desktop app in dev mode
npm run tauri dev

# Type-check
npm run lint

# Build frontend assets
npm run build

# Package desktop installer (Windows NSIS, Simplified Chinese & English)
npm run tauri build
```

## Project Structure

```text
inkpaper/
├── public/                 # Static frontend assets (including favicon icon.png)
├── src/
│   ├── assets/             # Built-in sample images and assets
│   ├── components/         # Sidebar, outline, annotations, settings, print preview, AI drawer, etc.
│   │   └── editor/         # Tiptap editor, extensions, slash menu, block menu, and custom NodeViews
│   ├── lib/                # Markdown converter, exporter, image store, metrics, Tauri bridge, etc.
│   ├── App.tsx             # Main application UI
│   └── main.tsx            # Frontend entry point
├── src-tauri/
│   ├── capabilities/       # Tauri v2 capability permissions
│   ├── icons/              # Application icons (png / ico)
│   ├── src/
│   │   ├── lib.rs          # Rust commands (file I/O, image I/O, window controls, AI streaming)
│   │   └── main.rs         # Desktop entry point
│   ├── Cargo.toml          # Rust dependencies
│   └── tauri.conf.json     # Tauri app & bundle configuration
├── icon.png                # Source app icon
├── index.html              # HTML entry point
├── package.json            # Frontend dependencies & scripts
└── vite.config.ts          # Vite configuration
```
