"use client";
import type { ReactNode } from "react";
import type { ElementProps } from "../../utilities/types";
import { cx } from "../../utilities/classes";
import s from "./FileExplorer.module.css";

export interface FileExplorerNode {
  id: string;
  label: string;
  icon?: ReactNode;
  children?: FileExplorerNode[];
}
export interface FileExplorerProps extends ElementProps<"div", "children"> {
  nodes: FileExplorerNode[];
  expanded: readonly string[];
  selected?: string;
  onToggleFolder: (id: string) => void;
  onSelectFile: (id: string) => void;
  heading?: ReactNode;
  actions?: ReactNode;
  empty?: ReactNode;
}
export function FileExplorer({
  nodes,
  expanded,
  selected,
  onToggleFolder,
  onSelectFile,
  heading = "Explorer",
  actions,
  empty,
  className,
  ...props
}: FileExplorerProps) {
  function render(items: FileExplorerNode[], depth: number): ReactNode {
    return items.map((node) => {
      const folder = node.children !== undefined;
      const open = expanded.includes(node.id);
      return (
        <div key={node.id}>
          <button
            type="button"
            className={s.row}
            style={{ paddingInlineStart: 8 + depth * 12 }}
            aria-expanded={folder ? open : undefined}
            aria-current={!folder && selected === node.id ? "true" : undefined}
            onClick={() =>
              folder ? onToggleFolder(node.id) : onSelectFile(node.id)
            }
            onKeyDown={(event) => {
              if (
                folder &&
                ((event.key === "ArrowRight" && !open) ||
                  (event.key === "ArrowLeft" && open))
              ) {
                event.preventDefault();
                onToggleFolder(node.id);
              }
            }}
          >
            <span className={s.chevron} data-open={open} aria-hidden="true">
              {folder && (
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path
                    d="m4 2 4 4-4 4"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </span>
            <span className={s.icon} aria-hidden="true">
              {node.icon}
            </span>
            <span className={s.label}>{node.label}</span>
          </button>
          {folder && open && render(node.children ?? [], depth + 1)}
        </div>
      );
    });
  }
  return (
    <div className={cx(s.root, className)} {...props}>
      <header className={s.heading}>
        <span>{heading}</span>
        {actions}
      </header>
      <div className={s.content} data-empty={!nodes.length}>
        {nodes.length ? render(nodes, 0) : empty}
      </div>
    </div>
  );
}
