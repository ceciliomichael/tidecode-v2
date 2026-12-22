import { useLayoutEffect, useRef, useState } from 'react'

export interface ChatScrollState { top: number; following: boolean }

/** Follow content growth until the reader moves away from the latest message. */
export function useChatFollowScroll(hasMessages: boolean, saved?: ChatScrollState, onUserScroll?: () => void, visible = true) {
  const scrollArea = useRef<HTMLElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const resume = useRef<() => void>(() => {})
  const [following, setFollowing] = useState(saved?.following ?? true)

  useLayoutEffect(() => {
    const area = scrollArea.current
    const messages = content.current
    if (!visible || !area || !messages) return
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
    let follow = saved?.following ?? true
    let restoreTop = saved && !follow ? saved.top : undefined
    setFollowing(follow)
    let frame = 0
    let ownScrollTop = -1
    let primeUntil = performance.now() + 250
    const bottom = () => Math.max(0, area.scrollHeight - area.clientHeight)
    function remember() {
      if (saved) {
        saved.following = follow
        if (restoreTop === undefined) saved.top = area!.scrollTop
      }
    }
    function snapToBottom() {
      area!.scrollTop = bottom()
      ownScrollTop = area!.scrollTop
      remember()
    }
    function paint() {
      frame = 0
      if (!follow || !area) return
      if (performance.now() < primeUntil) { snapToBottom(); return }
      const remaining = bottom() - area.scrollTop
      const next = reduceMotion.matches || remaining < 2 ? bottom() : area.scrollTop + Math.max(1, remaining * .26)
      area.scrollTop = next
      ownScrollTop = area.scrollTop
      remember()
      if (bottom() - area.scrollTop > 1) frame = requestAnimationFrame(paint)
    }
    function schedule() {
      if (restoreTop !== undefined && area) {
        area.scrollTop = Math.min(restoreTop, bottom())
        ownScrollTop = area.scrollTop
        if (bottom() >= restoreTop) restoreTop = undefined
        remember()
      }
      if (follow && performance.now() < primeUntil) snapToBottom()
      else if (follow && !frame) frame = requestAnimationFrame(paint)
    }
    function setFollow(next: boolean) {
      primeUntil = 0
      follow = next
      restoreTop = undefined
      remember()
      setFollowing(next)
      if (next) schedule()
      else { cancelAnimationFrame(frame); frame = 0 }
    }
    function onScroll() {
      if (!area || !area.clientHeight || !area.getClientRects().length || Math.abs(area.scrollTop - ownScrollTop) < 1) return
      if (follow && performance.now() < primeUntil) { snapToBottom(); return }
      onUserScroll?.()
      setFollow(bottom() - area.scrollTop <= 24)
    }
    function onWheel(event: WheelEvent) {
      primeUntil = 0
      if (event.deltaY !== 0 || event.deltaX !== 0) onUserScroll?.()
      if (event.deltaY < 0 && bottom() > 0) setFollow(false)
    }
    const startInteraction = () => { primeUntil = 0 }
    document.addEventListener('pointerdown', startInteraction, true)
    const observer = new ResizeObserver(schedule)
    observer.observe(messages)
    observer.observe(area)
    area.addEventListener('scroll', onScroll, { passive: true })
    area.addEventListener('wheel', onWheel, { passive: true })
    // A loaded or restored conversation starts at its final position, rather
    // than animating a complete history from top to bottom.
    if (follow) {
      area.scrollTop = bottom()
      ownScrollTop = area.scrollTop
      remember()
    }
    resume.current = () => setFollow(true)
    schedule()
    return () => {
      document.removeEventListener('pointerdown', startInteraction, true)
      observer.disconnect()
      area.removeEventListener('scroll', onScroll)
      area.removeEventListener('wheel', onWheel)
      cancelAnimationFrame(frame)
      resume.current = () => {}
    }
  }, [hasMessages, saved, onUserScroll, visible])

  return { scrollArea, content, following, jumpToLatest: () => resume.current() }
}
