import type { ControllerSnapshot } from '../../../shared/controller'
import { Dock } from './Dock'
import { HangarFloor } from './HangarFloor'
import { getPage, type PageId } from './pages'
import { TopBar } from './TopBar'
import { BayPage } from '../features/bay/BayPage'
import { CorePage } from '../features/core/CorePage'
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
      return <ScanPage />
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
  previousPageId,
  onPageChange,
  snapshot
}: {
  pageId: PageId
  previousPageId: PageId | null
  onPageChange: (page: PageId) => void
  snapshot: ControllerSnapshot
}) {
  const page = getPage(pageId)

  return (
    <div className={`app ${snapshot.connected ? 'is-on' : 'is-off'}`}>
      <HangarFloor />
      <div className="vignette" aria-hidden="true" />

      <TopBar page={page} snapshot={snapshot} />

      <main className="stage">
        <span className="hud-corner tl" aria-hidden="true" />
        <span className="hud-corner tr" aria-hidden="true" />
        <span className="hud-corner bl" aria-hidden="true" />
        <span className="hud-corner br" aria-hidden="true" />

        {previousPageId && (
          <div
            key={`out-${previousPageId}-${pageId}`}
            className="page-view is-leaving"
            aria-hidden="true"
          >
            <PageContent pageId={previousPageId} snapshot={snapshot} />
          </div>
        )}

        <div
          key={`in-${pageId}-${previousPageId ?? 'initial'}`}
          className={`page-view ${previousPageId ? 'is-entering' : ''}`}
        >
          <PageContent pageId={pageId} snapshot={snapshot} />
        </div>
      </main>

      <Dock active={pageId} onChange={(next) => onPageChange(next.id)} />
    </div>
  )
}
