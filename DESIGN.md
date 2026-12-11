---
name: DESIGN
description: Record useful, durable knowledge about the product and its design, including user workflows, interface conventions, and meaningful design decisions. Distinguish the implemented experience from confirmed decisions or intended direction. Update this document whenever there is useful information to preserve, whether or not implementation work has occurred.
---

## Styling convention

The default styling approach is plain CSS with shared values in `index.css` and component styles in CSS Modules.

- **`index.css`:** Define shared design values such as colors, spacing, fonts, and border radii as CSS custom properties, usually on `:root`. Keep resets, base fonts, and page defaults here. Load this file once at the app entry point or root layout.
- **CSS Modules (`*.module.css`):** Define each component's layout, appearance, responsive styles, and interaction states here. Use shared values from `globals.css` through `var(--variable-name)`. Modules can access these variables through the CSS cascade without importing `globals.css` again.

Keep values local when they belong to only one component. Create global variables for values that are reused or should stay consistent across the app, rather than turning every CSS value into a global variable.

## Initial coding chat

The desktop renderer defaults to light mode with Google Sans Flex and uses the original TideCode V1 light and dark palettes, mapped to SoftSurfaceUI tokens in `src/index.css`. Light mode has a #eef1ef shell and white workspace; dark mode has a #131314 shell and #171718 workspace. Both use V1's muted teal brand and selection colors, including settings tabs, active threads, and primary buttons. Native title-bar colors match the shell. The original TideCode wordmark appears in the title bar. A collapsible, resizable sidebar contains new-chat and toggle controls, thread/project search, a project selector, local thread history, and a settings entry. Desktop sidebar width/opacity, control position and workspace radius transitions use 300ms ease-out; the workspace has 28px left corners when expanded. Narrow windows use a SoftSurfaceUI sidebar drawer. Reduced-motion preferences disable workspace transitions.

The chat header displays only the active conversation title. The bottom composer has two rows: a transparent textarea with muted placeholder text starting at one line and expanding with content, and a right-aligned circular send button using V1's themed action and disabled colors. Enter submits and Shift+Enter inserts a newline. The composer and left-aligned user message bubbles use a thin 1px border, rounded corners and a tight floating shadow. Assistant responses appear as plain text without a bubble. The scrollable message area is 98% of the composer width within a shared responsive chat column. SoftSurfaceUI is the standard component system; compose and customize its source-owned controls before implementing new UI primitives. The global stylesheet is imported once from `src/index.css`.

## General settings controls

Use SoftSurfaceUI Tabs in `selectionOnly` mode for Theme, Follow-up behavior, and Send on Enter. This mode uses single-choice radio semantics without rendering content panels, while retaining the Tabs styling and keyboard navigation. Use Select for language.
