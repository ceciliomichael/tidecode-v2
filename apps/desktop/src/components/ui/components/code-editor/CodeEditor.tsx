"use client";
import "../../utilities/focusModality";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { editor as MonacoEditor } from "monaco-editor";
import { cx } from "../../utilities/classes";
import { useMergedRef } from "../../utilities/useMergedRef";
import { useControllableState } from "../../utilities/useControllableState";
import type { ElementProps } from "../../utilities/types";
import { FindReplace, type TextMatch } from "../find-replace/FindReplace";
import { CodeHeader } from "../markdown/code/CodeBlock";
import {
  resolveCodeLanguage,
  getCodeLanguageInfo,
} from "../markdown/code/language";
import { attachReadOnlyFeedback } from "./internal/readOnlyFeedback";
import { attachEditorScrollbars } from "./internal/scrollbars";
import { loadEditorEngine } from "./editorEngine";
import s from "./CodeEditor.module.css";

export interface CodeEditorControls {
  value: string;
  ready: boolean;
  readOnly: boolean;
  disabled: boolean;
  searchOpen: boolean;
  expanded: boolean;
  focus: () => void;
  openSearch: (replace?: boolean) => void;
  closeSearch: () => void;
  setExpanded: (expanded: boolean) => void;
}

export interface CodeEditorProps
  extends ElementProps<"div", "children" | "onChange"> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  onEditorMount?: (editor: MonacoEditor.IStandaloneCodeEditor) => void;
  language?: string;
  filename?: string;
  lineNumbers?: boolean;
  lineNumbersMinChars?: number;
  syntaxHighlighting?: boolean;
  findReplace?: boolean;
  highlightActiveLine?: boolean;
  tabSize?: number;
  /** Infer tabs or spaces and indentation width from the initially opened document. */
  detectIndentation?: boolean;
  wordWrap?: boolean;
  showToolbar?: boolean;
  showStatusBar?: boolean;
  height?: number | string;
  fontFamily?: string;
  fontSize?: number;
  lineHeight?: number;
  padding?: number;
  background?: string;
  selectionColor?: string;
  inactiveSelectionColor?: string;
  readOnly?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  toolbar?: ReactNode | ((controls: CodeEditorControls) => ReactNode);
}

function editorTheme() {
  return document.documentElement.dataset.theme === "dark"
    ? "github-dark"
    : "github-light";
}

function applyValue(
  instance: MonacoEditor.IStandaloneCodeEditor,
  value: string,
) {
  const model = instance.getModel();
  if (!model || model.getValue() === value) return;
  const current = model.getValue();
  let start = 0;
  while (
    start < current.length &&
    start < value.length &&
    current[start] === value[start]
  )
    start++;
  let oldEnd = current.length;
  let newEnd = value.length;
  while (
    oldEnd > start &&
    newEnd > start &&
    current[oldEnd - 1] === value[newEnd - 1]
  ) {
    oldEnd--;
    newEnd--;
  }
  const a = model.getPositionAt(start);
  const b = model.getPositionAt(oldEnd);
  instance.pushUndoStop();
  model.pushEditOperations(
    instance.getSelections(),
    [
      {
        range: {
          startLineNumber: a.lineNumber,
          startColumn: a.column,
          endLineNumber: b.lineNumber,
          endColumn: b.column,
        },
        text: value.slice(start, newEnd),
        forceMoveMarkers: true,
      },
    ],
    () => null,
  );
  instance.pushUndoStop();
}

export function CodeEditor({
  value: controlled,
  defaultValue = "",
  onValueChange,
  onEditorMount,
  language,
  filename,
  lineNumbers = true,
  lineNumbersMinChars = 6,
  syntaxHighlighting = true,
  findReplace = true,
  highlightActiveLine = true,
  tabSize = 2,
  detectIndentation = false,
  wordWrap = false,
  showToolbar = true,
  showStatusBar = true,
  height = 320,
  fontFamily,
  fontSize = 13,
  lineHeight = 20,
  padding = 6,
  background,
  selectionColor,
  inactiveSelectionColor,
  readOnly = false,
  disabled = false,
  autoFocus = false,
  toolbar,
  className,
  ref,
  style,
  onKeyDownCapture,
  ...props
}: CodeEditorProps) {
  const [value, setValue] = useControllableState(
    controlled,
    defaultValue,
    onValueChange,
  );
  const root = useRef<HTMLDivElement>(null);
  const mergedRef = useMergedRef(root, ref);
  const host = useRef<HTMLDivElement>(null);
  const searchPanel = useRef<HTMLDivElement>(null);
  const instance = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const engine = useRef<Awaited<ReturnType<typeof loadEditorEngine>> | null>(
    null,
  );
  const syncing = useRef(false);
  const latest = useRef({ value, setValue, onEditorMount, autoFocus });
  latest.current = { value, setValue, onEditorMount, autoFocus };
  const [ready, setReady] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState(false);
  const [position, setPosition] = useState({ lineNumber: 1, column: 1 });
  const [searchOpen, setSearchOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const resolved = resolveCodeLanguage(language, filename);
  const locked =
    disabled || readOnly || (controlled !== undefined && !onValueChange);
  const label = props["aria-label"] ?? filename ?? "Code editor";

  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;
    loadEditorEngine()
      .then((monaco) => {
        if (disposed || !host.current) return;
        engine.current = monaco;
        const model = monaco.editor.createModel(
          latest.current.value,
          "plaintext",
        );
        const editor = monaco.editor.create(host.current, {
          model,
          theme: editorTheme(),
          automaticLayout: true,
          roundedSelection: false,
          minimap: { enabled: false },
          glyphMargin: false,
          folding: false,
          lineDecorationsWidth: 8,
          lineNumbersMinChars: 6,
          scrollBeyondLastLine: false,
          scrollBeyondLastColumn: 2,
          overviewRulerLanes: 0,
          overviewRulerBorder: false,
          renderLineHighlight: "line",
          renderWhitespace: "none",
          occurrencesHighlight: "off",
          selectionHighlight: false,
          stickyScroll: { enabled: false },
          quickSuggestions: false,
          suggestOnTriggerCharacters: false,
          parameterHints: { enabled: false },
          hover: { enabled: "off" },
          links: false,
          contextmenu: false,
          bracketPairColorization: { enabled: false },
          guides: { indentation: false, bracketPairs: false },
          fontLigatures: false,
          scrollbar: {
            verticalScrollbarSize: 6,
            horizontalScrollbarSize: 6,
            useShadows: false,
            alwaysConsumeMouseWheel: false,
          },
          accessibilitySupport: "auto",
          cursorBlinking: "blink",
          cursorSmoothCaretAnimation: "off",
        });
        instance.current = editor;
        const scrollbars = attachEditorScrollbars(editor, host.current);
        const feedback = attachReadOnlyFeedback(
          editor,
          monaco.editor.ContentWidgetPositionPreference,
        );
        const changes = editor.onDidChangeModelContent(() => {
          if (!syncing.current) {
            latest.current.setValue(model.getValue());
            setRevision((previous) => previous + 1);
          }
        });
        const cursor = editor.onDidChangeCursorPosition((event) =>
          setPosition(event.position),
        );
        const theme = new MutationObserver(() =>
          monaco.editor.setTheme(editorTheme()),
        );
        theme.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["data-theme"],
        });
        cleanup = () => {
          theme.disconnect();
          changes.dispose();
          cursor.dispose();
          feedback.dispose();
          scrollbars.dispose();
          editor.dispose();
          model.dispose();
          instance.current = null;
          engine.current = null;
        };
        setReady(true);
        latest.current.onEditorMount?.(editor);
        if (latest.current.autoFocus) editor.focus();
      })
      .catch(() => {
        if (!disposed) setError(true);
      });
    return () => {
      disposed = true;
      cleanup?.();
    };
  }, []);

  useEffect(() => {
    const model = instance.current?.getModel();
    if (!ready || !model) return;
    const fallback = Math.max(1, tabSize);
    if (detectIndentation) model.detectIndentation(true, fallback);
    else model.updateOptions({ tabSize: fallback, insertSpaces: true });
    model.updateOptions({ trimAutoWhitespace: true });
  }, [ready, detectIndentation, tabSize]);

  useEffect(() => {
    const editor = instance.current;
    const monaco = engine.current;
    if (!ready || !editor || !monaco) return;
    const model = editor.getModel();
    const lang =
      syntaxHighlighting &&
      monaco.languages.getLanguages().some((item) => item.id === resolved)
        ? resolved
        : "plaintext";
    if (model) monaco.editor.setModelLanguage(model, lang);
    editor.updateOptions({
      ariaLabel: label,
      readOnly: locked,
      readOnlyMessage: { value: "This editor is read-only." },
      domReadOnly: disabled,
      lineNumbers: lineNumbers ? "on" : "off",
      lineNumbersMinChars,
      lineDecorationsWidth: lineNumbers ? 8 : 14,
      renderLineHighlight: highlightActiveLine ? "line" : "none",
      wordWrap: wordWrap ? "on" : "off",
      fontFamily:
        fontFamily ??
        (getComputedStyle(host.current!)
          .getPropertyValue("--ss-font-code")
          .trim() ||
          "monospace"),
      fontSize,
      lineHeight,
      padding: { top: padding, bottom: padding },
      autoIndent: "full",
    });
    if (disabled) editor.getDomNode()?.setAttribute("inert", "");
    else editor.getDomNode()?.removeAttribute("inert");
  }, [
    ready,
    resolved,
    syntaxHighlighting,
    locked,
    disabled,
    label,
    lineNumbers,
    lineNumbersMinChars,
    highlightActiveLine,
    wordWrap,
    fontFamily,
    fontSize,
    lineHeight,
    padding,
  ]);

  useEffect(() => {
    if (!ready || !instance.current) return;
    syncing.current = true;
    try {
      applyValue(instance.current, value);
    } finally {
      syncing.current = false;
    }
  }, [ready, value, revision]);

  useEffect(() => {
    if (!expanded) return;
    const element = root.current;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element?.showPopover?.();
    return () => {
      if (element?.matches(":popover-open")) element.hidePopover();
      document.body.style.overflow = previous;
    };
  }, [expanded]);

  function openSearch(replace = false) {
    if (disabled || !findReplace || !ready) return;
    setSearchOpen(true);
    setReplaceOpen(replace && !locked);
    requestAnimationFrame(() => {
      const field = searchPanel.current?.querySelector<HTMLInputElement>(
        'input[aria-label="Find"]',
      );
      field?.focus();
      field?.select();
    });
  }
  function closeSearch() {
    setSearchOpen(false);
    instance.current?.focus();
  }
  function selectMatch(match: TextMatch | null) {
    const editor = instance.current;
    const model = editor?.getModel();
    if (!editor || !model || !match) return;
    // FindReplace reports offsets in the current source. Update the model before
    // revealing the range, including when a replacement changed the text.
    syncing.current = true;
    try {
      applyValue(editor, latest.current.value);
    } finally {
      syncing.current = false;
    }
    const start = model.getPositionAt(match.start),
      end = model.getPositionAt(match.end);
    editor.setSelection({
      startLineNumber: start.lineNumber,
      startColumn: start.column,
      endLineNumber: end.lineNumber,
      endColumn: end.column,
    });
    editor.revealPositionInCenterIfOutsideViewport(start);
  }
  return (
    <div
      {...props}
      className={cx(s.root, className)}
      ref={mergedRef}
      popover={expanded ? "manual" : undefined}
      data-code-editor=""
      data-ready={ready}
      data-expanded={expanded}
      data-disabled={disabled}
      data-read-only={locked}
      style={
        {
          height,
          "--editor-background": background,
          "--editor-selection": selectionColor,
          "--editor-inactive-selection": inactiveSelectionColor,
          ...style,
        } as CSSProperties
      }
      aria-disabled={disabled || undefined}
      onKeyDownCapture={(event) => {
        onKeyDownCapture?.(event);
        if (event.defaultPrevented) return;
        const key = event.key.toLowerCase();
        if (
          (event.ctrlKey || event.metaKey) &&
          !event.altKey &&
          findReplace &&
          !disabled &&
          (key === "f" || key === "h")
        ) {
          event.preventDefault();
          event.stopPropagation();
          openSearch(key === "h");
        } else if (key === "escape" && (searchOpen || expanded)) {
          event.preventDefault();
          event.stopPropagation();
          if (searchOpen) closeSearch();
          else setExpanded(false);
        }
      }}
    >
      {showToolbar && (
        <CodeHeader
          filename={filename}
          language={resolved}
          code={value}
          copy={false}
        >
          <div className={s.toolbar} inert={disabled || undefined}>
            {typeof toolbar === "function"
              ? toolbar({
                  value,
                  ready,
                  readOnly: locked,
                  disabled,
                  searchOpen,
                  expanded,
                  focus: () => {
                    if (!disabled) instance.current?.focus();
                  },
                  openSearch,
                  closeSearch,
                  setExpanded: (next) => {
                    if (!next || (ready && !disabled)) setExpanded(next);
                  },
                })
              : toolbar}
          </div>
        </CodeHeader>
      )}
      <div className={s.body}>
        <div className={s.engine} ref={host} data-editor-surface="" />
        {!ready && (
          <div className={s.loading} role="status">
            {error ? "Editor unavailable. Reload to retry." : "Loading editor…"}
          </div>
        )}
        {findReplace && searchOpen && !disabled && (
          <div
            ref={searchPanel}
            className={s.search}
            role="dialog"
            aria-label="Find and replace"
            aria-modal={false}
          >
            <FindReplace
              text={value}
              onTextChange={setValue}
              variant="floating"
              replaceOpen={replaceOpen}
              onReplaceOpenChange={setReplaceOpen}
              readOnly={locked}
              allowReplace={!locked}
              onMatchChange={selectMatch}
              onClose={closeSearch}
            />
          </div>
        )}
      </div>
      {showStatusBar && (
        <div className={s.status}>
          <span>
            Ln {position.lineNumber}, Col {position.column}
          </span>
          <span>{detectIndentation ? "Indentation: Auto" : "Spaces: " + tabSize}</span>
          <span>{getCodeLanguageInfo(resolved, filename).label}</span>
        </div>
      )}
    </div>
  );
}
