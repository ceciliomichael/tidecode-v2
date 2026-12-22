import { useLayoutEffect, useRef, useState } from 'react'

/** Follow content growth until the reader moves away from the latest message. */
export function useChatFollowScroll(hasMessages: boolean) {
  const scrollArea = useRef<HTMLElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const resume = useRef<() => void>(() => {})
  const [following, setFollowing] = useState(true)

  useLayoutEffect(() => {
    const area = scrollArea.current
    const messages = content.current
    if (!area || !messages) return
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
    let follow = true
    let frame = 0
    let ownScrollTop = -1
    const bottom = () => Math.max(0, area.scrollHeight - area.clientHeight)
    function paint() {
      frame = 0
      if (!follow || !area) return
      const remaining = bottom() - area.scrollTop
      const next = reduceMotion.matches || remaining < 2 ? bottom() : area.scrollTop + Math.max(1, remaining * .26)
      area.scrollTop = next
      ownScrollTop = area.scrollTop
      if (bottom() - area.scrollTop > 1) frame = requestAnimationFrame(paint)
    }
    function schedule() { if (follow && !frame) frame = requestAnimationFrame(paint) }
    function setFollow(next: boolean) {
      follow = next
      setFollowing(next)
      if (next) schedule()
      else { cancelAnimationFrame(frame); frame = 0 }
    }
    function onScroll() {
      if (!area || Math.abs(area.scrollTop - ownScrollTop) < 1) return
      setFollow(bottom() - area.scrollTop <= 24)
    }
    function onWheel(event: WheelEvent) {
      if (event.deltaY < 0 && bottom() > 0) setFollow(false)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(messages)
    observer.observe(area)
    area.addEventListener('scroll', onScroll, { passive: true })
    area.addEventListener('wheel', onWheel, { passive: true })
    resume.current = () => setFollow(true)
    schedule()
    return () => {
      observer.disconnect()
      area.removeEventListener('scroll', onScroll)
      area.removeEventListener('wheel', onWheel)
      cancelAnimationFrame(frame)
      resume.current = () => {}
    }
  }, [hasMessages])

  return { scrollArea, content, following, jumpToLatest: () => resume.current() }
}
