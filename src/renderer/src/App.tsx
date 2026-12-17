import { useEffect, useState } from 'react'
import { HangarShell } from './app/HangarShell'
import type { PageId } from './app/pages'
import { useControllerSnapshot } from './lib/controllerStore'
import { MotionProvider } from './features/motion/MotionProvider'
import { MotionDirector } from './features/motion/MotionDirector'
import { BootLayer } from './features/motion/BootLayer'
import { BladeSoundBridge } from './features/audio/BladeSoundBridge'

export function App() {
  const snapshot = useControllerSnapshot()
  const [pageId, setPageId] = useState<PageId>('bay')
  const [previousPageId, setPreviousPageId] = useState<PageId | null>(null)

  const changePage = (next: PageId): void => {
    if (next === pageId) return
    setPreviousPageId(pageId)
    setPageId(next)
  }

  useEffect(() => {
    if (!previousPageId) return
    const timer = window.setTimeout(() => setPreviousPageId(null), 280)
    return () => window.clearTimeout(timer)
  }, [previousPageId])

  useEffect(() => {
    const onVisibility = (): void => {
      document.documentElement.classList.toggle('is-paused', document.hidden)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  return (
    <MotionProvider>
      <HangarShell
        pageId={pageId}
        previousPageId={previousPageId}
        onPageChange={changePage}
        snapshot={snapshot}
      />
      <MotionDirector snapshot={snapshot} />
      <BladeSoundBridge snapshot={snapshot} onBay={pageId === 'bay'} />
      <BootLayer />
    </MotionProvider>
  )
}
