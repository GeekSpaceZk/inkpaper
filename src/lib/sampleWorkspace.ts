import { WorkspaceNode } from '../types';

const now = Date.now();

export const SAMPLE_WORKSPACE_NODES: WorkspaceNode[] = [
  {
    id: 'doc-welcome',
    name: '欢迎使用知页.md',
    kind: 'file',
    parentId: null,
    updatedAt: now - 1000 * 60 * 5,
    annotations: [
      {
        id: 'ann-sample-1',
        quote: '像一张平整的棉纸与一支顺滑的钢笔',
        comment: '这句比喻很贴切，后续产品介绍页可以直接复用这个表达。',
        color: 'amber',
        resolved: false,
        createdAt: now - 1000 * 60 * 12,
        updatedAt: now - 1000 * 60 * 12,
      },
      {
        id: 'ann-sample-2',
        quote: '所见即所得与纯文本源码之间无缝切换',
        comment: '可以补充一句说明：切换源码模式时批注与数学公式都会完整保留。',
        color: 'sage',
        resolved: false,
        createdAt: now - 1000 * 60 * 6,
        updatedAt: now - 1000 * 60 * 6,
      },
    ],
    content: `# 欢迎使用知页 InkPaper

一款温润如纸的 **所见即所得** Markdown 编辑器。在这里，标题、公式、图表、表格与图片都在输入完成的瞬间优雅呈现在纸面上，让思维专注于文字本身。

![晨光书桌与棉纸手账](./src/assets/images/paper_desk_editorial_1798469449877.jpg)

> 好的写作工具应当<mark data-annotation-id="ann-sample-1" data-annotation-color="amber" data-annotation-resolved="false">像一张平整的棉纸与一支顺滑的钢笔</mark>——当你落笔时，它悄然隐去自身，只留下文字的节奏与呼吸。

## 即时渲染的写作体验

直接输入常见的 Markdown 语法即可触发实时排版转换，也可以随时输入 \`/\` 唤起块级插入菜单，或选中文字调出浮动格式条。按下 \`Ctrl + /\`（macOS 为 \`⌘ + /\`）可在<mark data-annotation-id="ann-sample-2" data-annotation-color="sage" data-annotation-resolved="false">**所见即所得**与**纯文本源码**之间无缝切换</mark>。

- [x] 支持多标签页、文件树管理与本地自动保存
- [x] 实时提取文档大纲目录，精确统计中英文字数与阅读耗时
- [x] 原生内置 KaTeX 数学公式与 Mermaid 流程图就地编辑
- [ ] 直接粘贴剪贴板截图，或拖入本地图片插入正文
- [ ] 一键导出独立 HTML、打印高清 PDF 或复制公众号兼容富文本

## 数学公式与流程图

在长文与技术推导中，行内公式如欧拉恒等式 $e^{i\\pi} + 1 = 0$ 与文本自然齐平；点击下方任意公式块或流程图即可就地编辑源码并实时预览。

$$
\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}
$$

\`\`\`mermaid
flowchart LR
  A[落笔输入] --> B{即时解析}
  B -->|文本排版| C[和纸画布]
  B -->|公式与图表| D[KaTeX / Mermaid]
  C --> E[导出 HTML · PDF · 富文本]
  D --> E
\`\`\`

## 常用排版快捷键

| 功能操作 | Windows / Linux | macOS |
| :--- | :--- | :--- |
| 切换源码视图 | \`Ctrl + /\` | \`⌘ + /\` |
| 保存当前文档 | \`Ctrl + S\` | \`⌘ + S\` |
| 新建空白文档 | \`Ctrl + N\` | \`⌘ + N\` |
| 折叠左侧栏 | \`Ctrl + B\` | \`⌘ + B\` |
| 唤起插入菜单 | 输入 \`/\` | 输入 \`/\` |

## 开始你的第一篇手稿

你可以直接修改这篇文档，也可以从左侧文件树新建文件夹与 Markdown 文件。所有修改会自动保存在本地浏览器存储中；若在本地使用 Electron 运行，则会直接读写磁盘上的真实 \`.md\` 文件与同级 \`assets/\` 图片目录。
`,
  },
  {
    id: 'doc-math-diagrams',
    name: '公式与图表笔记.md',
    kind: 'file',
    parentId: null,
    updatedAt: now - 1000 * 60 * 42,
    content: `# 公式与图表笔记

本文展示知页内置的 **KaTeX 数学排版** 与 **Mermaid 矢量图表** 渲染能力。点击任意公式块或图表，即可就地展开源码编辑区。

## 1. 常用数学表达式

行内变量示例：当损失函数 $\\mathcal{L}(\\theta)$ 对参数向量 $\\theta \\in \\mathbb{R}^d$ 可微时，梯度下降的更新步长写作 $\\theta_{t+1} = \\theta_t - \\eta \\nabla_\\theta \\mathcal{L}(\\theta_t)$。

### 交叉熵损失函数

$$
\\mathcal{L}(\\mathbf{y}, \\hat{\\mathbf{y}}) = -\\frac{1}{N} \\sum_{i=1}^{N} \\sum_{c=1}^{C} y_{i,c} \\log(\\hat{y}_{i,c})
$$

### 矩阵与线性变换

$$
A = \\begin{pmatrix}
\\cos\\theta & -\\sin\\theta \\\\
\\sin\\theta & \\cos\\theta
\\end{pmatrix}, \\quad \\det(A) = \\cos^2\\theta + \\sin^2\\theta = 1
$$

### 贝叶斯定理

$$
P(H \\mid E) = \\frac{P(E \\mid H)\\,P(H)}{P(E)}
$$

## 2. 时序图与系统交互

下面是一段描述 Electron 桌面端安全保存文件流程的时序图：

\`\`\`mermaid
sequenceDiagram
  participant U as 渲染进程 (编辑器)
  participant P as Preload 安全桥
  participant M as Main 主进程
  participant D as 本地文件系统

  U->>P: saveImage / writeFile
  P->>M: ipcRenderer.invoke
  M->>D: 校验路径并写入磁盘
  D-->>M: 写入完成与时间戳
  M-->>P: 返回相对路径与结果
  P-->>U: 更新保存状态为已保存
\`\`\`

## 3. 代码高亮示例

\`\`\`typescript
interface SaveResult {
  ok: boolean;
  updatedAt?: number;
  error?: string;
}

export function formatReadingTime(words: number): string {
  const minutes = Math.max(1, Math.ceil(words / 320));
  return \`预计阅读 \${minutes} 分钟\`;
}
\`\`\`
`,
  },
  {
    id: 'folder-essays',
    name: '阅读与随笔',
    kind: 'folder',
    parentId: null,
    updatedAt: now - 1000 * 60 * 240,
    expanded: true,
  },
  {
    id: 'doc-paper-essay',
    name: '安静的纸面写作.md',
    kind: 'file',
    parentId: 'folder-essays',
    updatedAt: now - 1000 * 60 * 180,
    content: `# 安静的纸面写作

人们常常以为效率来自更多的按钮、更密的面板与更快的跳转。然而在真正需要深思的时刻，==恰到好处的留白==才是让思路延展的容器。

## 一张纸的温度

将编辑器的底色从刺眼的纯白微调至温润的棉纸色 \`#FAF8F4\`，让文字落在柔和的暖灰墨色 \`#23201C\` 上。长时间阅读时，眼睛不再承受冷光屏幕的锐利对比，段落之间的呼吸也显得自然而从容。

### 关于字距与行宽

中文排版讲究**疏密有致**。我们将正文行高设定在 \`1.78\` 倍，将舒适阅读宽度收束在 \`68ch\` 至 \`76ch\` 之间，既避免视线在宽屏上长距离来回扫描，也为复杂的长句保留了充足的停顿感。

## 专注模式的意义

试着点击底部状态栏的**专注**开关。此时光标所在段落之外的文字会悄然退至柔和的灰度，桌面仿佛只剩下一盏台灯照亮的那几行字。写完一段，按下回车，新的段落自然被点亮——这就是纸面写作应有的秩序。

---

*写于晨光微露的书桌旁。*
`,
  },
];
