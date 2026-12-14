import type { PageDefinition } from './pages'

export function PlaceholderPage({ page }: { page: PageDefinition }) {
  return (
    <div className="phase-placeholder">
      <p className="hud-label">{page.bayLabel}</p>
      <h1>{page.title}</h1>
      <p>{page.description}</p>
      <span className="phase-tag">{page.phase}</span>
    </div>
  )
}
