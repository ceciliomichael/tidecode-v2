"use client";
import { hasKeyboardFocusIntent } from "../../utilities/focusModality";
import {
  cloneElement,
  Fragment,
  isValidElement,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cx } from "../../utilities/classes";
import type { RootProps } from "../../utilities/types";
import { useFloatingLayer } from "../../utilities/useFloatingLayer";
import { getActiveModal, subscribeModal } from "../../utilities/modalLayer";
import s from "./Tooltip.module.css";
export interface TooltipProps extends RootProps<"span", "content"> {
  content: ReactNode;
  children: ReactNode;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
}
export function Tooltip({
  content,
  children,
  side = "top",
  align = "center",
  className,
  onPointerEnter,
  onPointerMove,
  onPointerLeave,
  onFocus,
  onBlur,
  onKeyDown,
  onClickCapture,
  ...props
}: TooltipProps) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const pointerBlocked = useRef(false);
  const open = hovered || focused;
  function dismiss() {
    pointerBlocked.current = true;
    setHovered(false);
    setFocused(false);
  }
  // Do not revive a stale tooltip when a modal returns focus to its opener.
  useLayoutEffect(() => {
    if (!open) return;
    return subscribeModal(() => {
      pointerBlocked.current = false;
      setHovered(false);
      setFocused(false);
    });
  }, [open]);
  useFloatingLayer(anchor, tip, open, { side, align, gap: 8 });
  const child =
    isValidElement<{ tabIndex?: number; "aria-describedby"?: string }>(
      children,
    ) && children.type !== Fragment
      ? children
      : null;
  const trigger = child
    ? cloneElement(child, {
        tabIndex: child.props.tabIndex ?? 0,
        "aria-describedby": [child.props["aria-describedby"], id]
          .filter(Boolean)
          .join(" "),
      })
    : children;
  return (
    <span
      {...props}
      className={cx(s.wrap, className)}
      data-open={open}
      onClickCapture={(e) => {
        onClickCapture?.(e);
        if (anchor.current?.contains(e.target as Node)) {
          dismiss();
        }
      }}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        pointerBlocked.current = false;
      }}
      onPointerMove={(e) => {
        onPointerMove?.(e);
        const modal = getActiveModal();
        if (
          !e.defaultPrevented &&
          e.pointerType !== "touch" &&
          !pointerBlocked.current &&
          (!modal || modal.contains(e.currentTarget))
        ) {
          setHovered(true);
        }
      }}
      onPointerLeave={(e) => {
        onPointerLeave?.(e);
        pointerBlocked.current = false;
        setHovered(false);
      }}
      onFocus={(e) => {
        onFocus?.(e);
        if (
          !e.defaultPrevented &&
          hasKeyboardFocusIntent() &&
          !e.currentTarget.contains(e.relatedTarget)
        ) {
          setFocused(true);
        }
      }}
      onBlur={(e) => {
        onBlur?.(e);
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (!e.defaultPrevented && e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation();
          dismiss();
        }
      }}
    >
      <span
        ref={anchor}
        className={s.anchor}
        tabIndex={child ? undefined : 0}
        aria-describedby={child ? undefined : id}
      >
        {trigger}
      </span>
      <span
        ref={tip}
        id={id}
        role="tooltip"
        className={s.tip}
        data-side={side}
        data-align={align}
      >
        {content}
      </span>
    </span>
  );
}
