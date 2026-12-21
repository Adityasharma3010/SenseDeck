import { useEffect, useLayoutEffect, useRef } from 'react'
import type { ControllerSnapshot } from '../../../shared/controller'
import { useMotion } from '../features/motion/MotionProvider'
import {
  HARD_CAP_MS,
  JUMP_MS,
  SWAP_AT_MS,
  cancelPageChange,
  settleIncomingPage,
  startPageJump
} from '../features/motion/timelines/pageChange'
import { Dock } from './Dock'
import { HangarFloor } from './HangarFloor'
import { getPage, type PageId } from './pages'
import { TopBar } from './TopBar'
import { BayPage } from '../features/bay/BayPage'
import { CorePage } from '../features/core/CorePage'
import { FeelPage } from '../features/feel/FeelPage'
import { ForgePage } from '../features/forge/ForgePage'
import { ScanPage } from '../features/scan/ScanPage'
import { ToolsPage } from '../features/tools/ToolsPage'

function PageContent({
  pageId,
  snapshot
}: {
  pageId: PageId
  snapshot: ControllerSnapshot
}) {
  switch (pageId) {
    case 'bay':
      return <BayPage snapshot={snapshot} />
    case 'scan':
      return <ScanPage snapshot={snapshot} />
    case 'feel':
      return <FeelPage snapshot={snapshot} />
    case 'forge':
      return <ForgePage />
    case 'tools':
      return <ToolsPage />
    case 'core':
      return <CorePage snapshot={snapshot} />
  }
}

export function HangarShell({
  pageId,
  onPageChange,
  snapshot
}: {
  pageId: PageId
  onPageChange: (page: PageId) => void
  snapshot: ControllerSnapshot
}) {
  const page = getPage(pageId)
  const { fx, reducedMotion } = useMotion()
  const rootRef = useRef<HTMLDivElement>(null)

  const onPageChangeRef = useRef(onPageChange)
  onPageChangeRef.current = onPageChange
  const pageIdRef = useRef(pageId)
  pageIdRef.current = pageId

  const swapTimer = useRef(0)
  const finishTimer = useRef(0)
  const capTimer = useRef(0)
  const activeJump = useRef(false)
  const pendingTarget = useRef<PageId | null>(null)
  const settleOnCommit = useRef(false)

  const clearTimers = (): void => {
    window.clearTimeout(swapTimer.current)
    swapTimer.current = 0
    window.clearTimeout(finishTimer.current)
    finishTimer.current = 0
    window.clearTimeout(capTimer.current)
    capTimer.current = 0
  }

  const finishJump = (): void => {
    clearTimers()
    cancelPageChange()
    activeJump.current = false
    pendingTarget.current = null
    settleOnCommit.current = false
  }

  const startJump = (next: PageId, immediate: boolean): void => {
    const root = rootRef.current
    if (!root) return

    clearTimers()
    cancelPageChange()
    activeJump.current = false
    pendingTarget.current = null
    settleOnCommit.current = false

    if (reducedMotion) {
      if (next !== pageIdRef.current) onPageChangeRef.current(next)
      return
    }

    const started = startPageJump({ root, fx, targetPage: next })
    if (!started) {
      if (next !== pageIdRef.current) onPageChangeRef.current(next)
      return
    }

    activeJump.current = true
    pendingTarget.current = next

    if (immediate) {
      // Fast-click path: swap now, reset scale, restart the jump.
      if (next !== pageIdRef.current) {
        settleOnCommit.current = true
        onPageChangeRef.current(next)
      } else {
        settleIncomingPage({ root, reduced: reducedMotion, pageId: pageIdRef.current })
      }
    } else {
      // Normal path: swap under the flash peak.
      swapTimer.current = window.setTimeout(() => {
        swapTimer.current = 0
        settleOnCommit.current = true
        onPageChangeRef.current(next)
      }, SWAP_AT_MS)
    }

    finishTimer.current = window.setTimeout(finishJump, JUMP_MS)
    capTimer.current = window.setTimeout(finishJump, HARD_CAP_MS)
  }

  const handleSelect = (next: PageId): void => {
    if (next === (pendingTarget.current ?? pageId)) return
    startJump(next, activeJump.current)
  }

  useLayoutEffect(() => {
    if (!settleOnCommit.current) return
    settleOnCommit.current = false
    const root = rootRef.current
    if (!root) return
    settleIncomingPage({ root, reduced: reducedMotion, pageId })
  }, [pageId, reducedMotion])

  useEffect(() => {
    if (!reducedMotion) return
    const target = pendingTarget.current
    clearTimers()
    cancelPageChange()
    activeJump.current = false
    pendingTarget.current = null
    settleOnCommit.current = false
    if (target && target !== pageIdRef.current) onPageChangeRef.current(target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion])

  useEffect(() => {
    return () => {
      window.clearTimeout(swapTimer.current)
      window.clearTimeout(finishTimer.current)
      window.clearTimeout(capTimer.current)
      cancelPageChange()
    }
  }, [])

  return (
    <div
      ref={rootRef}
      className={`app ${snapshot.connected ? 'is-on' : 'is-off'}`}
    >
      <HangarFloor />
      <div className="vignette" aria-hidden="true" />

      <TopBar page={page} snapshot={snapshot} />

      <main className="stage">
        <span className="hud-corner tl" aria-hidden="true" />
        <span className="hud-corner tr" aria-hidden="true" />
        <span className="hud-corner bl" aria-hidden="true" />
        <span className="hud-corner br" aria-hidden="true" />

        <div key={pageId} className="page-view">
          <PageContent pageId={pageId} snapshot={snapshot} />
        </div>
      </main>

      <Dock active={pageId} onChange={(next) => handleSelect(next.id)} />
    </div>
  )
}
