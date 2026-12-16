"use client";
import type { ReactNode } from "react";
import type { ElementProps } from "../../utilities/types";
import { cx } from "../../utilities/classes";
import { IconButton } from "../button/Button";
import s from "./EditorTabs.module.css";

export interface EditorTab {
  id: string;
  label: string;
  icon?: ReactNode;
  dirty?: boolean;
  title?: string;
}
export interface EditorTabsProps extends ElementProps<"div", "children"> {
  tabs: EditorTab[];
  value?: string;
  onValueChange: (id: string) => void;
  onClose: (id: string) => void;
}
export function EditorTabs({
  tabs,
  value,
  onValueChange,
  onClose,
  className,
  ...props
}: EditorTabsProps) {
  return (
    <div
      className={cx(s.root, className)}
      {...props}
      role="group"
      aria-label="Open files"
      onWheel={(event) => {
        if (Math.abs(event.deltaY) > Math.abs(event.deltaX))
          event.currentTarget.scrollLeft += event.deltaY;
      }}
    >
      {tabs.map((tab, index) => (
        <div
          className={s.tab}
          key={tab.id}
          data-active={tab.id === value}
          onMouseDown={(event) => {
            if (event.button === 1) event.preventDefault();
          }}
          onAuxClick={(event) => {
            if (event.button !== 1) return;
            event.preventDefault();
            onClose(tab.id);
          }}
        >
          <button
            type="button"
            className={s.select}
            title={tab.title ?? tab.label}
            aria-label={tab.label}
            aria-pressed={tab.id === value}
            onClick={() => onValueChange(tab.id)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
                return;
              event.preventDefault();
              const next =
                (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) %
                tabs.length;
              onValueChange(tabs[next].id);
              const buttons = event.currentTarget
                .closest('[role="group"]')
                ?.querySelectorAll<HTMLButtonElement>("." + s.select);
              buttons?.[next]?.focus();
            }}
          >
            <span className={s.icon} aria-hidden="true">
              {tab.icon}
            </span>
            <span className={s.label}>{tab.label}</span>
          </button>
          <IconButton
            className={s.close}
            size="sm"
            variant="ghost"
            label={"Close " + tab.label}
            onClick={() => onClose(tab.id)}
          >
            {tab.dirty ? (
              <span className={s.dirty} aria-label="Unsaved changes" />
            ) : (
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path
                  d="m3 3 6 6m0-6-6 6"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </IconButton>
        </div>
      ))}
    </div>
  );
}
