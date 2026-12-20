import { useLayoutEffect, useRef, type RefObject } from 'react'
import styles from './WorkspaceShell.module.css'

interface SidebarResizeHandleProps {
  panel: RefObject<HTMLElement | null>
  reverse?: boolean
  label?: string
  controlsId: string
  minWidth: number
  disabled: boolean
  onResize: (width: number) => void
  onResizePreview: (width: number) => void
}

function maximumWidth(minWidth: number) {
  return Math.max(minWidth, Math.min(minWidth + window.innerWidth * 0.12, window.innerWidth - 360))
}

export function SidebarResizeHandle({
  panel, controlsId, minWidth, disabled, onResize, onResizePreview, reverse = false, label = 'Resize sidebar',
}: SidebarResizeHandleProps) {
  const handle = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointerId: number; startX: number; startWidth: number; width?: number } | null>(null)

  useLayoutEffect(() => {
    const element = handle.current
    const sidebar = panel.current
    if (!element || !sidebar || disabled) return

    // Keep accessibility values current without rendering React on window resize.
    function sync() {
      element!.setAttribute('aria-valuemax', String(Math.round((reverse ? Math.max(minWidth, window.innerWidth * 0.5) : maximumWidth(minWidth)))))
      element!.setAttribute('aria-valuenow', String(Math.round(sidebar!.getBoundingClientRect().width)))
    }
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(sidebar)
    window.addEventListener('resize', sync)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', sync)
    }
  }, [panel, minWidth, disabled, reverse])

  function clampWidth(width: number) {
    return Math.max(minWidth, Math.min(width, (reverse ? Math.max(minWidth, window.innerWidth * 0.5) : maximumWidth(minWidth))))
  }

  function finish(pointerId: number) {
    const current = drag.current
    if (current?.pointerId !== pointerId) return
    drag.current = null
    handle.current?.removeAttribute('data-dragging')
    if (current.width !== undefined) onResize(current.width)
  }

  return (
    <div
      ref={handle}
      className={styles.resizeHandle}
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-controls={controlsId}
      aria-valuemin={minWidth}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      onPointerDown={(event) => {
        if (disabled || event.button !== 0 || !panel.current) return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startWidth: panel.current.getBoundingClientRect().width,
        }
        event.currentTarget.setAttribute('data-dragging', 'true')
      }}
      onPointerMove={(event) => {
        const current = drag.current
        if (disabled || !current || current.pointerId !== event.pointerId) return
        current.width = clampWidth(current.startWidth + (event.clientX - current.startX) * (reverse ? -1 : 1))
        onResizePreview(current.width)
      }}
      onPointerUp={(event) => finish(event.pointerId)}
      onPointerCancel={(event) => finish(event.pointerId)}
      onLostPointerCapture={(event) => finish(event.pointerId)}
      onKeyDown={(event) => {
        if (disabled || !panel.current) return
        const width = panel.current.getBoundingClientRect().width
        const step = window.innerWidth / 100
        let next: number
        if (event.key === 'Home') next = minWidth
        else if (event.key === 'End') next = (reverse ? Math.max(minWidth, window.innerWidth * 0.5) : maximumWidth(minWidth))
        else if (event.key === 'ArrowLeft') next = width + (reverse ? step : -step)
        else if (event.key === 'ArrowRight') next = width + (reverse ? -step : step)
        else return
        event.preventDefault()
        onResize(clampWidth(next))
      }}
    />
  )
}
