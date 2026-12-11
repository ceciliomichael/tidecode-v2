import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { PanelLeft, SquarePen } from 'lucide-react'
import { IconButton } from '../ui/components/button/Button'
import { Resizable, ResizableHandle, ResizablePanel } from '../ui/components/resizable/Resizable'
import { Sidebar, SidebarDrawer } from '../ui/components/sidebar/Sidebar'
import { Tooltip } from '../ui/components/tooltip/Tooltip'
import styles from './WorkspaceShell.module.css'

const DEFAULT_SIDEBAR_WIDTH = 336
const RESIZE_HANDLE_WIDTH = 6
const MOBILE_BREAKPOINT = 768

interface WorkspaceShellProps {
  sidebar: ReactNode
  onNewChat?: () => void
  sidebarTitle?: string
  children: ReactNode
}

export function WorkspaceShell({ sidebar, onNewChat, sidebarTitle = 'Chats', children }: WorkspaceShellProps) {
  const body = useRef<HTMLDivElement>(null)
  const [containerWidth, setContainerWidth] = useState(window.innerWidth)
  const [desktopOpen, setDesktopOpen] = useState(true)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [preferredWidth, setPreferredWidth] = useState(DEFAULT_SIDEBAR_WIDTH)

  useLayoutEffect(() => {
    const element = body.current
    if (!element) return

    const observer = new ResizeObserver(([entry]) => {
      setContainerWidth(Math.max(1, entry.contentRect.width))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const mobile = containerWidth < MOBILE_BREAKPOINT
  const sidebarOpen = !mobile && desktopOpen
  const available = Math.max(1, containerWidth - RESIZE_HANDLE_WIDTH)
  const maxWidth = Math.max(
    DEFAULT_SIDEBAR_WIDTH,
    Math.min(DEFAULT_SIDEBAR_WIDTH + containerWidth * 0.12, available - 360),
  )
  const sidebarWidth = Math.min(preferredWidth, maxWidth)
  const share = sidebarOpen ? sidebarWidth / available * 100 : 0
  const toggleLabel = (mobile ? mobileOpen : desktopOpen) ? 'Collapse sidebar' : 'Open sidebar'

  function toggleSidebar() {
    if (mobile) {
      setMobileOpen((open) => !open)
    } else {
      setDesktopOpen((open) => !open)
    }
  }

  function newChat() {
    onNewChat?.()
    setMobileOpen(false)
  }

  const sidebarProps = {
    label: sidebarTitle + ' sidebar',
    variant: 'inset' as const,
    background: 'transparent',
    border: false,
    padding: 18,
    itemGap: 5,
    itemRadius: 12,
    className: styles.sidebar,
  }

  return (
    <div className={styles.shell}>
      <div className={styles.titlebar}>
        <span
          className={styles.wordmark}
          role="img"
          aria-label="TideCode"
          style={{ maskImage: 'url("' + import.meta.env.BASE_URL + 'assets/tidecode-wordmark.svg")' }}
        />
      </div>

      <div ref={body} className={styles.body} data-sidebar-open={sidebarOpen} data-new-chat={Boolean(onNewChat)}>
        <div
          className={styles.controls}
          style={{ '--new-chat-left': sidebarOpen ? Math.max(sidebarWidth - 76, 40) + 'px' : '40px' } as CSSProperties}
        >
          <Tooltip content={toggleLabel} side="bottom">
            <IconButton
              label={toggleLabel}
              variant="ghost"
              aria-expanded={mobile ? mobileOpen : desktopOpen}
              onClick={toggleSidebar}
            >
              <PanelLeft size={18} />
            </IconButton>
          </Tooltip>
          {onNewChat && <div className={styles.newChat}>
            <Tooltip content="New chat" side="bottom">
              <IconButton label="New chat" variant="ghost" onClick={newChat}>
                <SquarePen size={18} />
              </IconButton>
            </Tooltip>
          </div>}
        </div>

        <Resizable
          className={styles.split}
          value={[share, 100 - share]}
          onValueChange={([next]) => setPreferredWidth(next / 100 * available)}
          keyboardStep={1}
        >
          <ResizablePanel
            className={styles.sidebarPanel}
            minSize={sidebarOpen ? DEFAULT_SIDEBAR_WIDTH / available * 100 : 0}
            maxSize={sidebarOpen ? maxWidth / available * 100 : 0}
            inert={!sidebarOpen}
            aria-hidden={!sidebarOpen}
          >
            {!mobile && (
              <Sidebar {...sidebarProps} width={sidebarWidth}>
                {sidebar}
              </Sidebar>
            )}
          </ResizablePanel>
          <ResizableHandle
            className={styles.resizeHandle}
            aria-label="Resize sidebar"
            disabled={!sidebarOpen}
            showGrip={false}
          />
          <ResizablePanel className={styles.workspace}>
            {children}
          </ResizablePanel>
        </Resizable>

        {mobile && (
          <SidebarDrawer
            title={sidebarTitle}
            open={mobileOpen}
            onOpenChange={setMobileOpen}
            sidebarProps={{ ...sidebarProps, width: 'min(336px, 88vw)' }}
          >
            {sidebar}
          </SidebarDrawer>
        )}
      </div>
    </div>
  )
}
