export type ScrollAxis = "horizontal" | "vertical";

export interface ScrollMetrics {
  viewport: number;
  content: number;
  position: number;
  /** Distance from the target's leading edge to the scrollable track. */
  insetStart?: number;
}

export interface ScrollAdapter {
  read: (axis: ScrollAxis) => ScrollMetrics;
  write: (axis: ScrollAxis, position: number) => void;
}

export const overlayScrollbarAttribute = "data-ss-overlay-scrollbars";
export const scrollAdapterChangeEvent = "ss-scroll-adapter-change";

const adapters = new WeakMap<HTMLElement, ScrollAdapter>();

export function getScrollAdapter(target: HTMLElement) {
  return adapters.get(target);
}

export function registerScrollAdapter(
  target: HTMLElement,
  adapter: ScrollAdapter,
) {
  adapters.set(target, adapter);
  notifyScrollAdapter(target);
  return () => {
    if (adapters.get(target) === adapter) {
      adapters.delete(target);
      notifyScrollAdapter(target);
    }
  };
}

export function notifyScrollAdapter(target: HTMLElement) {
  target.dispatchEvent(new Event(scrollAdapterChangeEvent, { bubbles: true }));
}
