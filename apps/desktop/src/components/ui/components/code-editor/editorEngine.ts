import type * as Monaco from "monaco-editor";
import {
  codeHighlightLanguages,
  loadEditorHighlighter,
  warmEditorGrammar,
  warmMarkdownEmbeds,
} from "../markdown/code/highlight";

let loading: ReturnType<typeof initialize> | undefined;
let ready: Awaited<ReturnType<typeof initialize>> | undefined;

/** A retained, already-tokenized model can mount without waiting for a promise. */
export function getReadyEditorEngine() {
  return ready;
}

/** Load once on the client, without a CDN or global mutable editor instances. */
export function loadEditorEngine() {
  if (!loading)
    loading = initialize()
      .then((engine) => (ready = engine))
      .catch((error) => {
        loading = undefined;
        throw error;
      });
  return loading;
}

/** Resolve the current language before the first model can be shown. */
export async function loadEditorLanguage(
  requested: () => string,
  markdownSources?: () => readonly string[],
) {
  let candidate = requested();
  const [monaco] = await Promise.all([
    loadEditorEngine(),
    warmEditorGrammar(candidate),
  ]);
  for (;;) {
    const language = await monaco.prepareLanguage(
      candidate,
      candidate === "markdown" ? markdownSources?.() : undefined,
    );
    const latest = requested();
    if (latest === candidate) return { monaco, language };
    candidate = latest;
  }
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
    loadEditorHighlighter(),
  ]);
  const registered = new Set(monaco.languages.getLanguages().map(({ id }) => id));
  for (const id of codeHighlightLanguages) {
    if (registered.has(id)) continue;
    monaco.languages.register({ id });
    registered.add(id);
  }
  const tokenizers = new Map<string, () => Monaco.IDisposable>();
  const installed = new Map<string, Monaco.IDisposable>();
  let markdownGrammarCount = 0;
  const adapter = {
    ...monaco,
    editor: { ...monaco.editor },
    async prepareLanguage(id: string, markdownSources?: readonly string[]) {
      if (
        !registered.has(id) &&
        !monaco.languages.getLanguages().some((item) => item.id === id)
      ) return "plaintext";
      const install = tokenizers.get(id);
      if (!install) return id;
      if (!installed.has(id)) await warmEditorGrammar(id);
      if (id === "markdown" && markdownSources?.length) {
        await warmMarkdownEmbeds(markdownSources);
        const count = highlighter.getLoadedLanguages().length;
        if (markdownGrammarCount !== count) {
          installed.get(id)?.dispose();
          installed.delete(id);
          markdownGrammarCount = count;
        }
      }
      if (!installed.has(id)) installed.set(id, install());
      return id;
    },
  };
  // Shiki's adapter installs tokenizers for a fixed list in one call and
  // owns the theme mapping. Capture their registrations until each real
  // grammar is ready, rather than reinstalling the adapter on every open.
  bridge.shikiToMonaco(
    { ...highlighter, getLoadedLanguages: () => codeHighlightLanguages },
    {
      ...adapter,
      languages: {
        ...monaco.languages,
        setTokensProvider(id: string, provider: Monaco.languages.TokensProvider) {
          tokenizers.set(id, () => monaco.languages.setTokensProvider(id, provider));
        },
      },
    } as unknown as Parameters<typeof bridge.shikiToMonaco>[1],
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
  releaseIdleScriptWorkers(monaco);
  return adapter;
}

const scriptWorkerGraceMs = 30_000;

function releaseIdleScriptWorkers(monaco: typeof Monaco) {
  const { editor, typescript } = monaco;

  for (const [id, defaults] of [
    ["typescript", typescript.typescriptDefaults],
    ["javascript", typescript.javascriptDefaults],
  ] as const) {
    let pending: ReturnType<typeof setTimeout> | undefined;
    const hasModels = (except?: Monaco.editor.ITextModel) =>
      editor.getModels().some((model) => model !== except && model.getLanguageId() === id);
    const cancel = () => {
      clearTimeout(pending);
      pending = undefined;
    };
    const schedule = (removed?: Monaco.editor.ITextModel) => {
      if (pending !== undefined || hasModels(removed)) return;
      pending = setTimeout(() => {
        pending = undefined;
        // Monaco 0.58 ignores setMaximumWorkerIdleTime. Reapplying the
        // unchanged options stops its worker via the supported reset path.
        // The same providers and settings recreate it when needed.
        if (!hasModels()) defaults.setWorkerOptions(defaults.workerOptions);
      }, scriptWorkerGraceMs);
    };

    editor.onDidCreateModel((model) => {
      if (model.getLanguageId() === id) cancel();
    });
    editor.onWillDisposeModel((model) => {
      if (model.getLanguageId() === id) schedule(model);
    });
    editor.onDidChangeModelLanguage(({ model, oldLanguage }) => {
      if (model.getLanguageId() === id) cancel();
      else if (oldLanguage === id) schedule();
    });
  }
}
