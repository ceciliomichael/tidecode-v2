import { useLayoutEffect, useRef, useState } from 'react'

export interface ChatScrollState { top: number; following: boolean }

/** Bottom-anchor each live layout before paint; manual jumps remain separate. */
export function useChatFollowScroll(hasMessages: boolean, saved?: ChatScrollState, onUserScroll?: () => void, visible = true, streaming = false, revision?: unknown) {
  const scrollArea = useRef<HTMLElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const engine = useRef<{ jump: () => void; pause: () => void; setStreaming: (running: boolean) => void; contentChanged: () => void } | null>(null)
  const streamingRef = useRef(streaming)
  const [following, setFollowing] = useState(saved?.following ?? true)

  useLayoutEffect(() => {
    streamingRef.current = streaming
    engine.current?.setStreaming(streaming)
    engine.current?.contentChanged()
  }, [streaming, revision])

  useLayoutEffect(() => {
    const area = scrollArea.current
    const messages = content.current
    if (!visible || !area || !messages) return
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
    let follow = saved?.following ?? true
    let restoreTop = saved && !follow ? saved.top : undefined
    let running = streamingRef.current
    let paused = false
    let manual = false
    let frame = 0
    let ownScrollTop = -1
    let lastObservedTop = area.scrollTop
    let gestureActive = false
    let primeUntil = running ? 0 : performance.now() + 250
    const bottom = () => Math.max(0, area.scrollHeight - area.clientHeight)
    setFollowing(follow)

    function remember() {
      if (saved) {
        saved.following = follow
        if (restoreTop === undefined) saved.top = area!.scrollTop
      }
    }
    function stopFrame() {
      cancelAnimationFrame(frame)
      frame = 0
    }
    function writeTop(top: number) {
      if (Math.abs(area!.scrollTop - top) >= .5) area!.scrollTop = top
      ownScrollTop = area!.scrollTop
      lastObservedTop = area!.scrollTop
      remember()
    }
    function paintManualJump() {
      frame = 0
      if (!manual || !area) return
      const distance = bottom() - area.scrollTop
      writeTop(reduceMotion.matches || distance <= 2 ? bottom() : area.scrollTop + Math.max(1, distance * .26))
      if (bottom() - area.scrollTop > 1) frame = requestAnimationFrame(paintManualJump)
      else manual = false
    }
    function schedule() {
      if (restoreTop !== undefined) {
        writeTop(Math.min(restoreTop, bottom()))
        if (bottom() >= restoreTop) restoreTop = undefined
        remember()
      }
      // V1-style pre-paint anchor, not a new scrolling animation per token.
      if (running && follow && !paused && !manual && !gestureActive) writeTop(bottom())
      else if (!running && follow && performance.now() < primeUntil) writeTop(bottom())
      else if (manual && !frame) frame = requestAnimationFrame(paintManualJump)
      else if (!running && !manual && bottom() - area!.scrollTop > 24 && follow) {
        follow = false
        remember()
        setFollowing(false)
      }
    }
    function setFollow(next: boolean) {
      primeUntil = 0
      follow = next
      restoreTop = undefined
      remember()
      setFollowing(next)
      if (next) schedule()
      else { manual = false; stopFrame() }
    }
    function onScroll() {
      if (!area || !area.clientHeight || !area.getClientRects().length || Math.abs(area.scrollTop - ownScrollTop) < 1) return
      if (!running && follow && performance.now() < primeUntil) { writeTop(bottom()); return }
      onUserScroll?.()
      const direction = area.scrollTop - lastObservedTop
      lastObservedTop = area.scrollTop
      if (direction < -.5) setFollow(false)
      else if (direction > .5 && bottom() - area.scrollTop <= 24) setFollow(true)
    }
    function onWheel(event: WheelEvent) {
      primeUntil = 0
      if (event.deltaY !== 0 || event.deltaX !== 0) onUserScroll?.()
      if (event.deltaY < 0 && bottom() > 0) setFollow(false)
      else if (event.deltaY > 0 && area && bottom() - area.scrollTop <= 24) setFollow(true)
    }
    function startInteraction(event: PointerEvent) {
      primeUntil = 0
      if (!(event.target instanceof Element) || !area) return
      const bounds = area.getBoundingClientRect()
      const thumb = event.target.closest('[data-ss-scrollbar-thumb="vertical"]')
      const ownThumb = !!thumb && event.clientX >= bounds.right - 12 && event.clientX <= bounds.right + 2 && event.clientY >= bounds.top && event.clientY <= bounds.bottom
      if (area.contains(event.target) || ownThumb) { gestureActive = true; manual = false; stopFrame(); if (ownThumb) setFollow(false) }
    }
    function endInteraction() { if (gestureActive) { gestureActive = false; schedule() } }
    function onKey(event: KeyboardEvent) {
      if (['ArrowUp', 'PageUp', 'Home'].includes(event.key)) setFollow(false)
      else if (event.key === 'End') engine.current?.jump()
    }
    document.addEventListener('pointerdown', startInteraction, true)
    window.addEventListener('pointerup', endInteraction, true)
    window.addEventListener('pointercancel', endInteraction, true)
    area.addEventListener('keydown', onKey)
    const observer = new ResizeObserver(schedule)
    observer.observe(messages)
    observer.observe(area)
    area.addEventListener('scroll', onScroll, { passive: true })
    area.addEventListener('wheel', onWheel, { passive: true })
    if (follow) writeTop(bottom())
    engine.current = {
      jump() { paused = false; manual = true; setFollow(true) },
      pause() { paused = true; manual = false; primeUntil = 0; stopFrame(); setFollow(bottom() - area.scrollTop <= 24) },
      contentChanged: schedule,
      setStreaming(next) {
        if (running === next) return
        running = next
        primeUntil = 0
        if (next) {
          paused = false
          if (bottom() - area.scrollTop <= 24) setFollow(true)
          else schedule()
        } else {
          // Natural completion preserves the last edge; Stop has paused the anchor.
          manual = false
          stopFrame()
          if (follow && !paused) writeTop(bottom())
        }
      },
    }
    schedule()
    return () => {
      document.removeEventListener('pointerdown', startInteraction, true)
      window.removeEventListener('pointerup', endInteraction, true)
      window.removeEventListener('pointercancel', endInteraction, true)
      area.removeEventListener('keydown', onKey)
      observer.disconnect()
      area.removeEventListener('scroll', onScroll)
      area.removeEventListener('wheel', onWheel)
      stopFrame()
      engine.current = null
    }
  }, [hasMessages, saved, onUserScroll, visible])

  return { scrollArea, content, following, jumpToLatest: () => engine.current?.jump(), pauseFollow: () => engine.current?.pause() }
}
