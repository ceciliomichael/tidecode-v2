---
name: Markdown showcase
description: A tour of the dedicated Markdown document preview.
tags:
  - documentation
  - example
---

# Markdown preview showcase

A complete example of what a local Markdown document can render in TideCode. Open this file with **Ctrl+Shift+V** to explore the preview in its own tab.

- [Jump to code](#code-and-syntax)
- [Jump to diagrams](#diagrams)
- [Jump to images](#images-and-links)
- [Open another Markdown preview](docs/architecture/desktop.md)
- [Open a source file](apps/desktop/src/App.tsx)

---

## Typography

Plain text, **bold**, *italic*, ***bold italic***, and ~~strikethrough~~ all render naturally. Inline code such as `const total = 42` preserves its formatting.

### Third-level heading
#### Fourth-level heading
##### Fifth-level heading
###### Sixth-level heading

> A regular quotation can span several lines.
>
> It also supports a second paragraph and nested formatting.

> [!NOTE]
> This is a note.

> [!TIP]
> Use the source tab to edit this document and return to its preview.

> [!IMPORTANT]
> Local links are resolved relative to the Markdown file.

> [!WARNING]
> External images are not fetched automatically.

> [!CAUTION]
> Raw HTML is intentionally not executed or rendered.

## Lists and tasks

1. Open a project.
2. Open a Markdown document.
   - Nested unordered item
   - Another nested item
3. Preview it.

- An unordered item
- Another unordered item
  - Nested item

- [x] File preview available
- [x] Relative document navigation
- [ ] Another task to complete

## Tables

| Feature | Status | Example |
| :--- | :---: | ---: |
| Heading links | Ready | 1 |
| Local image | Ready | 2 |
| Code blocks | Ready | 3 |
| Math | Ready | 4 |

## Code and syntax

```typescript
interface Project {
  name: string
  files: string[]
}

const project: Project = {
  name: 'TideCode',
  files: ['README.md', 'src/index.ts'],
}

console.log(project.name)
```

```python
def greet(name: str) -> str:
    return f"Hello, {name}!"

print(greet("TideCode"))
```

```json
{
  "editor": {
    "theme": "dark",
    "wordWrap": false
  }
}
```

```diff
- const message = 'previous';
+ const message = 'updated';
```

An indented code example:

    echo "Four spaces create a code block"

## Mathematics

Inline math: $E = mc^2$.

$$
\sum_{k=1}^{n} k = \frac{n(n+1)}{2}
$$

$$
\begin{bmatrix}
1 & 2 \\
3 & 4
\end{bmatrix}
$$

## Diagrams

```mermaid
flowchart TD
    A[Open project] --> B[Open Markdown]
    B --> C[Read source]
    B --> D[Open preview]
    D --> E[Follow a local link]
```

```mermaid
sequenceDiagram
    participant User
    participant Editor
    participant Preview
    User->>Editor: Open document
    Editor->>Preview: Render Markdown
    Preview-->>User: Show document
```

## Images and links

![Local project image](docs/assets/markdown-preview-example.svg "Local project SVG")

The above image is read from this project, not the network.

![External image placeholder](https://example.org/preview.png)

- [Project handoff](PERSISTENT.md)
- [Desktop architecture](docs/architecture/desktop.md)
- [TideCode application source](apps/desktop/src/App.tsx)
- [Relative document link with fragment](docs/architecture/desktop.md#desktop-app)
- [Back to the top](#markdown-preview-showcase)
- [CommonMark reference](https://commonmark.org/) opens in the system browser only when clicked.
- [Reference-style link][commonmark]

[commonmark]: https://commonmark.org/

## Footnotes

Footnotes are useful for adding information without interrupting the text.[^details]

[^details]: This is the text of the footnote. Its return link jumps back to the reference in this same document.

---

This preview supports CommonMark, GitHub-flavored Markdown features, math, callouts, and supported diagram fences. Raw HTML, automatic remote-image loading, and arbitrary external protocols are intentionally disabled.
