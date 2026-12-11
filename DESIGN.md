---
name: DESIGN
description: Record useful, durable knowledge about the product and its design, including user workflows, interface conventions, and meaningful design decisions. Distinguish the implemented experience from confirmed decisions or intended direction. Update this document whenever there is useful information to preserve, whether or not implementation work has occurred.
---

## Styling convention

The default styling approach is plain CSS with shared values in `index.css` and component styles in CSS Modules.

- **`index.css`:** Define shared design values such as colors, spacing, fonts, and border radii as CSS custom properties, usually on `:root`. Keep resets, base fonts, and page defaults here. Load this file once at the app entry point or root layout.
- **CSS Modules (`*.module.css`):** Define each component's layout, appearance, responsive styles, and interaction states here. Use shared values from `globals.css` through `var(--variable-name)`. Modules can access these variables through the CSS cascade without importing `globals.css` again.

Keep values local when they belong to only one component. Create global variables for values that are reused or should stay consistent across the app, rather than turning every CSS value into a global variable.
