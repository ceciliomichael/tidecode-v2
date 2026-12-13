import type * as Monaco from "monaco-editor";
import {
  codeHighlightLanguages,
  createEditorHighlighter,
} from "../markdown/code/highlight";

let loading: Promise<typeof Monaco> | undefined;

/** Load once on the client, without a CDN or global mutable editor instances. */
export function loadEditorEngine() {
  if (!loading)
    loading = initialize().catch((error) => {
      loading = undefined;
      throw error;
    });
  return loading;
}

async function initialize() {
  // Explicit package-relative module workers are bundled locally. Preserve
  // the application's worker integration if it already provides one.
  const environment = globalThis.MonacoEnvironment;
  if (!environment?.getWorker && !environment?.getWorkerUrl) {
    globalThis.MonacoEnvironment = {
      ...environment,
      getWorker: (_moduleId, label) => {
        if (label === "typescript" || label === "javascript")
          return new Worker(
            new URL(
              "monaco-editor/languages/features/typescript/ts.worker.js",
              import.meta.url,
            ),
            { type: "module" },
          );
        if (label === "json")
          return new Worker(
            new URL(
              "monaco-editor/languages/features/json/json.worker.js",
              import.meta.url,
            ),
            { type: "module" },
          );
        if (["css", "scss", "less"].includes(label))
          return new Worker(
            new URL(
              "monaco-editor/languages/features/css/css.worker.js",
              import.meta.url,
            ),
            { type: "module" },
          );
        if (["html", "handlebars", "razor"].includes(label))
          return new Worker(
            new URL(
              "monaco-editor/languages/features/html/html.worker.js",
              import.meta.url,
            ),
            { type: "module" },
          );
        return new Worker(
          new URL("monaco-editor/editor/editor.worker.js", import.meta.url),
          { type: "module" },
        );
      },
    };
  }
  const [monaco, bridge, highlighter] = await Promise.all([
    import("monaco-editor"),
    import("@shikijs/monaco"),
    createEditorHighlighter(),
  ]);
  const adapter = { ...monaco, editor: { ...monaco.editor } };
  for (const id of codeHighlightLanguages) {
    if (!monaco.languages.getLanguages().some((language) => language.id === id))
      monaco.languages.register({ id });
  }
  bridge.shikiToMonaco(
    highlighter,
    adapter as unknown as Parameters<typeof bridge.shikiToMonaco>[1],
  );
  for (const dark of [false, true]) {
    const name = dark ? "github-dark" : "github-light";
    const theme = bridge.textmateThemeToMonacoTheme(
      highlighter.getTheme(name),
    ) as unknown as Monaco.editor.IStandaloneThemeData;
    const surface = dark ? "#181818" : "#ffffff";
    const selection = dark ? "#26384c" : "#dce8f8";
    adapter.editor.defineTheme(name, {
      ...theme,
      colors: {
        ...theme.colors,
        "editor.background": surface,
        "editorGutter.background": surface,
        "editor.foreground": dark ? "#ededed" : "#171717",
        "editorLineNumber.foreground": dark ? "#a3a3a3" : "#525252",
        "editorLineNumber.activeForeground": dark ? "#ededed" : "#171717",
        "editor.selectionBackground": selection,
        "editor.inactiveSelectionBackground": dark ? "#222d3a" : "#e8eef7",
        "editor.lineHighlightBackground": dark ? "#ffffff08" : "#00000006",
        "editor.lineHighlightBorder": "#00000000",
        "diffEditor.diagonalFill": dark ? "#38383d" : "#d4d9d5",
        "diffEditor.insertedLineBackground": dark ? "#10b9813d" : "#10b9812e",
        "diffEditor.removedLineBackground": dark ? "#ef44443d" : "#ef44442e",
        "diffEditor.insertedTextBackground": "#00000000",
        "diffEditor.removedTextBackground": "#00000000",
        "diffEditorGutter.insertedLineBackground": "#00000000",
        "diffEditorGutter.removedLineBackground": "#00000000",
        "diffEditor.unchangedCodeBackground": "#00000000",
        "diffEditor.unchangedRegionBackground": surface,
        "diffEditor.unchangedRegionForeground": dark ? "#a3a3a3" : "#525252",
        "diffEditor.unchangedRegionShadow": "#00000000",
        "scrollbarSlider.background": "#88888855",
        "scrollbarSlider.hoverBackground": "#88888888",
        "scrollbarSlider.activeBackground": "#888888aa",
      },
    });
  }
  return adapter;
}
