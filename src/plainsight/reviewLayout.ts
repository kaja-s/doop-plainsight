/* plainsight review mode (Canvas.reviewMode): the room its sidebar and its name tab take over the
   stage. The stage still spans the window; fits and zooms centre in what is left. */
import type { StageInsets } from '../lib/viewFit'

/** the review sidebar down the right edge: the breadcrumb, then the level's detail */
export const REVIEW_PANEL_W = 392

/** room at the top for the tab with the project's name (8px down, 36px tall) */
export const REVIEW_TOP_INSET = 52

export const REVIEW_INSETS: StageInsets = { top: REVIEW_TOP_INSET, right: REVIEW_PANEL_W, bottom: 0, left: 0 }

/** the most a level's fit zooms in: a test's HTML at its own size, never blown up. The camera's glide
 *  (Stage's fly-to a box), the first overview and the level a camera reads as all fit with it, so a
 *  camera that lands on a level always reads as that level. */
export const REVIEW_FIT_MAX_ZOOM = 1

/** what floats over the canvas (the name tab, the zoom buttons): a white box, a hairline and a soft drop */
export const FLOATING =
  'border border-ps-border bg-ps-surface shadow-[0_1px_2px_rgba(0,0,0,0.08),0_4px_12px_rgba(0,0,0,0.1)]'
