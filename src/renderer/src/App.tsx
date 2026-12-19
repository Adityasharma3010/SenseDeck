import { useEffect, useState } from 'react'
import { HangarShell } from './app/HangarShell'
import type { PageId } from './app/pages'
import { useControllerSnapshot } from './lib/controllerStore'
import { MotionProvider } from './features/motion/MotionProvider'
import { MotionDirector } from './features/motion/MotionDirector'
import { IdleLayer } from './features/motion/IdleLayer'
import { BootLayer } from './features/motion/BootLayer'
import { BladeSoundBridge } from './features/audio/BladeSoundBridge'

export function App() {
  const snapshot = useControllerSnapshot()
  const [pageId, setPageId] = useState<PageId>('bay')

  const changePage = (next: PageId): void => {
    if (next === pageId) return
    setPageId(next)
  }

  useEffect(() => {
    const onVisibility = (): void => {
      document.documentElement.classList.toggle('is-paused', document.hidden)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  return (
    <MotionProvider>
      <HangarShell pageId={pageId} onPageChange={changePage} snapshot={snapshot} />
      <MotionDirector snapshot={snapshot} />
      <IdleLayer active={pageId === 'bay'} />
      <BladeSoundBridge snapshot={snapshot} onBay={pageId === 'bay'} />
      <BootLayer />
    </MotionProvider>
  )
}
