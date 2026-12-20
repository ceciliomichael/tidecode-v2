import { normalizeCodeLanguage } from "./language";

// Load only a bounded set of common languages; unknown languages remain plain text.
const loaders = {
  javascript: () => import("@shikijs/langs/javascript"),
  typescript: () => import("@shikijs/langs/typescript"),
  jsx: () => import("@shikijs/langs/jsx"),
  tsx: () => import("@shikijs/langs/tsx"),
  json: () => import("@shikijs/langs/json"),
  jsonc: () => import("@shikijs/langs/jsonc"),
  json5: () => import("@shikijs/langs/json5"),
  dotenv: () => import("@shikijs/langs/dotenv"),
  dockerfile: () => import("@shikijs/langs/dockerfile"),
  toml: () => import("@shikijs/langs/toml"),
  ini: () => import("@shikijs/langs/ini"),
  xml: () => import("@shikijs/langs/xml"),
  powershell: () => import("@shikijs/langs/powershell"),
  css: () => import("@shikijs/langs/css"),
  html: () => import("@shikijs/langs/html"),
  bash: () => import("@shikijs/langs/bash"),
  python: () => import("@shikijs/langs/python"),
  markdown: () => import("@shikijs/langs/markdown"),
  yaml: () => import("@shikijs/langs/yaml"),
  sql: () => import("@shikijs/langs/sql"),
  diff: () => import("@shikijs/langs/diff"),
  go: () => import("@shikijs/langs/go"),
  rust: () => import("@shikijs/langs/rust"),
  java: () => import("@shikijs/langs/java"),
  csharp: () => import("@shikijs/langs/csharp"),
};
export interface HighlightToken {
  content: string;
  light?: string;
  dark?: string;
}
export type HighlightLines = HighlightToken[][];
type Language = keyof typeof loaders;
async function createHighlighter() {
  const [
    { createHighlighterCore },
    { createJavaScriptRegexEngine },
    light,
    dark,
  ] = await Promise.all([
    import("shiki/core"),
    import("shiki/engine/javascript"),
    import("@shikijs/themes/github-light"),
    import("@shikijs/themes/github-dark"),
  ]);
  return createHighlighterCore({
    themes: [light.default, dark.default],
    langs: [],
    engine: createJavaScriptRegexEngine(),
  });
}
let highlighter: ReturnType<typeof createHighlighter> | undefined;
const loading = new Map<Language, Promise<void>>();
export async function loadCodeHighlighter(requested: readonly string[]) {
  const engine = await (highlighter ??= createHighlighter());
  await Promise.all(
    requested.map(async (name) => {
      const language = normalizeCodeLanguage(name) as Language;
      if (
        !Object.hasOwn(loaders, language) ||
        engine.getLoadedLanguages().includes(language)
      )
        return;
      let task = loading.get(language);
      if (!task) {
        task = loaders[language]().then((module) =>
          engine.loadLanguage(module.default),
        );
        loading.set(language, task);
      }
      await task;
    }),
  );
  return engine;
}

export const codeHighlightLanguages = Object.keys(loaders);

/** A separate tokenizer instance prevents editor theme state from being
 * changed by read-only dual-theme CodeBlock highlighting. */
export async function createEditorHighlighter() {
  const engine = await createHighlighter();
  for (const load of Object.values(loaders)) {
    const language = await load();
    await engine.loadLanguage(language.default);
  }
  return engine;
}

export async function highlightCode(
  code: string,
  requested: string,
): Promise<HighlightLines | null> {
  const language = normalizeCodeLanguage(requested) as Language;
  if (!Object.hasOwn(loaders, language) || code.length > 100_000) return null;
  const engine = await loadCodeHighlighter([language]);
  const lines = engine.codeToTokensWithThemes(code, {
    lang: language,
    themes: { light: "github-light", dark: "github-dark" },
  });
  return code.split("\n").map((raw, i) => {
    const line = lines[i];
    if (!line || line.map((token) => token.content).join("") !== raw)
      return [{ content: raw }];
    return line.map((token) => ({
      content: token.content,
      light: token.variants.light?.color,
      dark: token.variants.dark?.color,
    }));
  });
}
