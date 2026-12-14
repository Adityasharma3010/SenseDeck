import { PlaceholderPage } from '../../app/PlaceholderPage'
import { getPage } from '../../app/pages'

export function CorePage() {
  return <PlaceholderPage page={getPage('core')} />
}
