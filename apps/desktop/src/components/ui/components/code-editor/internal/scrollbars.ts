import type { editor as MonacoEditor } from "monaco-editor";
import {
  notifyScrollAdapter,
  overlayScrollbarAttribute,
  registerScrollAdapter,
} from "../../overlay-scrollbars/internal/scrollAdapter";

/** Monaco owns the virtual scroll position; the shared manager owns its paint. */
export function attachEditorScrollbars(
  editor: MonacoEditor.IStandaloneCodeEditor,
  host: HTMLElement,
  isVisible = () => true,
) {
  const unregister = registerScrollAdapter(host, {
    read(axis) {
      const layout = editor.getLayoutInfo();
      if (!isVisible() || editor.getDomNode()?.hasAttribute("inert")) {
        return { viewport: 0, content: 0, position: 0 };
      }
      return axis === "vertical"
        ? {
            viewport: layout.height,
            content: editor.getScrollHeight(),
            position: editor.getScrollTop(),
          }
        : {
            viewport: layout.contentWidth,
            content: editor.getScrollWidth(),
            position: editor.getScrollLeft(),
            insetStart: layout.contentLeft,
          };
    },
    write(axis, position) {
      if (axis === "vertical") editor.setScrollTop(position);
      else editor.setScrollLeft(position);
    },
  });
  const root = document.documentElement;
  let shared: boolean | undefined;
  function sync() {
    const enabled = root.hasAttribute(overlayScrollbarAttribute);
    if (enabled === shared) return;
    shared = enabled;
    editor.updateOptions({
      scrollbar: {
        vertical: enabled ? "hidden" : "auto",
        horizontal: enabled ? "hidden" : "auto",
        verticalScrollbarSize: enabled ? 0 : 6,
        horizontalScrollbarSize: enabled ? 0 : 6,
      },
    });
    notifyScrollAdapter(host);
  }
  const observer = new MutationObserver(sync);
  observer.observe(root, {
    attributes: true,
    attributeFilter: [overlayScrollbarAttribute],
  });
  const scroll = editor.onDidScrollChange(() => notifyScrollAdapter(host));
  const layout = editor.onDidLayoutChange(() => notifyScrollAdapter(host));
  sync();
  return {
    dispose() {
      observer.disconnect();
      scroll.dispose();
      layout.dispose();
      unregister();
    },
  };
}
