import { useEffect, useRef, useState, type RefObject } from "react";
import { loadEditorLanguage } from "../editorEngine";
import { viewerTheme } from "./viewerOptions";

type Engine = Awaited<ReturnType<typeof loadEditorLanguage>>["monaco"];

interface Viewer {
  models: readonly ReturnType<Engine["editor"]["createModel"]>[];
  dispose(): void;
}

/** Mount nearby viewers only; the engine is shared and each model is owned by its viewer. */
export function useViewerEngine(
  host: RefObject<HTMLDivElement | null>,
  requested: string,
  sources: readonly string[],
  setup: (engine: Engine, host: HTMLDivElement, language: string) => Viewer,
) {
  const latest = useRef({ setup, requested, sources });
  const active = useRef<{ engine: Engine; viewer: Viewer } | null>(null);
  useEffect(() => {
    latest.current = { setup, requested, sources };
  }, [setup, requested, sources]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let cancelled = false;
    let started = false;
    let viewer: Viewer | undefined;
    let theme: MutationObserver | undefined;
    let observer: IntersectionObserver | undefined;
    const start = () => {
      if (started || cancelled) return;
      started = true;
      observer?.disconnect();
      void loadEditorLanguage(
        () => latest.current.requested,
        () => latest.current.sources,
      )
        .then(({ monaco: engine, language }) => {
          if (cancelled) return;
          engine.editor.setTheme(viewerTheme());
          viewer = latest.current.setup(engine, element, language);
          active.current = { engine, viewer };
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
      active.current = null;
      viewer?.dispose();
    };
  }, [host]);

  useEffect(() => {
    const mounted = active.current;
    if (status !== "ready" || !mounted) return;
    const { engine, viewer } = mounted;
    if (
      requested !== "markdown" &&
      viewer.models.every((model) => model.getLanguageId() === requested)
    ) return;
    let current = true;
    const apply = (language: string) => {
      if (!current || active.current !== mounted) return;
      for (const model of viewer.models) {
        if (model.getLanguageId() !== language)
          engine.editor.setModelLanguage(model, language);
      }
    };
    void engine.prepareLanguage(requested, sources).then(apply, () => apply("plaintext"));
    return () => { current = false };
  }, [requested, status, sources]);
  return status;
}
