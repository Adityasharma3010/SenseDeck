import type { PageDefinition, PageId } from './pages'
import { PAGES } from './pages'

function DockIcon({ id }: { id: PageId }) {
  switch (id) {
    case 'bay':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3 20 7.5v9L12 21 4 16.5v-9L12 3Z" />
          <circle cx="12" cy="12" r="2.5" />
        </svg>
      )
    case 'scan':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" />
          <path d="M4 12h16" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      )
    case 'feel':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 6h9a4 4 0 0 1 0 8H8" />
          <path d="M5 14h5a4 4 0 0 1 0 8" />
          <path d="M5 4v4M5 18v4" />
        </svg>
      )
    case 'forge':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M13 2c.6 3.1-1.4 4.1-2.5 5.7C9.3 9.6 8 11.2 8 13.2a4 4 0 0 0 8 .1c0-2.1-1-3.6-2.1-5.1 0 1.9-1 2.7-1.1 3.6-.8-.9-1.1-2.1-.8-3.8" />
          <path d="M6 19.5h12" />
        </svg>
      )
    case 'tools':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14.8 6.2a4.1 4.1 0 0 0-5.5 5.5L4 17v3h3l5.3-5.3a4.1 4.1 0 0 0 5.5-5.5l-2.4 2.4-2-2 2.4-2.4Z" />
        </svg>
      )
    case 'core':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3" />
          <path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3" />
        </svg>
      )
  }
}

export function Dock({
  active,
  onChange
}: {
  active: PageId
  onChange: (page: PageDefinition) => void
}) {
  const activeIndex = Math.max(0, PAGES.findIndex((page) => page.id === active))

  return (
    <footer className="dock-wrap">
      <div className="dock">
        <nav className="dock-track" aria-label="Hangar sections">
          <span
            className="dock-indicator"
            style={{ transform: `translateX(${activeIndex * 100}%)` }}
            aria-hidden="true"
          />
          {PAGES.map((page) => (
            <button
              key={page.id}
              type="button"
              data-page={page.id}
              className={`dock-item ${active === page.id ? 'is-active' : ''}`}
              aria-current={active === page.id ? 'page' : undefined}
              onClick={() => onChange(page)}
            >
              <DockIcon id={page.id} />
              <span>{page.label}</span>
            </button>
          ))}
        </nav>
      </div>
    </footer>
  )
}
