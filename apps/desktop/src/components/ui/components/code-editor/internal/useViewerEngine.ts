import { useEffect, useRef, useState, type RefObject } from "react";
import { loadEditorEngine } from "../editorEngine";
import { viewerTheme } from "./viewerOptions";

type Engine = Awaited<ReturnType<typeof loadEditorEngine>>;

/** Mount nearby viewers only; the engine is shared and each model is owned by its viewer. */
export function useViewerEngine(
  host: RefObject<HTMLDivElement | null>,
  setup: (engine: Engine, host: HTMLDivElement) => () => void,
) {
  const latest = useRef(setup);
  useEffect(() => {
    latest.current = setup;
  }, [setup]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let cancelled = false;
    let started = false;
    let cleanup: (() => void) | undefined;
    let theme: MutationObserver | undefined;
    let observer: IntersectionObserver | undefined;
    const start = () => {
      if (started || cancelled) return;
      started = true;
      observer?.disconnect();
      void loadEditorEngine()
        .then((engine) => {
          if (cancelled) return;
          cleanup = latest.current(engine, element);
          engine.editor.setTheme(viewerTheme());
          theme = new MutationObserver(() =>
            engine.editor.setTheme(viewerTheme()),
          );
          theme.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["data-theme"],
          });
          setStatus("ready");
        })
        .catch(() => {
          if (!cancelled) setStatus("error");
        });
    };
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) start();
        },
        { rootMargin: "600px" },
      );
      observer.observe(element);
    } else if (element.clientWidth > 0) {
      start();
    }
    return () => {
      cancelled = true;
      observer?.disconnect();
      theme?.disconnect();
      cleanup?.();
    };
  }, [host]);
  return status;
}
