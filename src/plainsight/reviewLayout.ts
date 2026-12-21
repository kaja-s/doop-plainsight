/* plainsight review mode (Canvas.reviewMode): the room its sidebar and its name tab take over the
   stage. The stage still spans the window; fits and zooms centre in what is left. */
import { useMemo } from 'react'
import { create } from 'zustand'
import type { StageInsets } from '../lib/viewFit'

/** the review sidebar down the right edge: the breadcrumb, then the level's detail. Its width is the
 *  reviewer's: dragged by its left edge between the bounds below, kept in localStorage. */
export const REVIEW_PANEL_W = 392
export const REVIEW_PANEL_MIN = 320
const PANEL_KEY = 'plainsight:review-panel-w'

/** the widest the sidebar goes: 800px, room for a laptop screen at half size (720px), and never more
 *  than 65% of the window */
export function panelMax() {
  const win = typeof window === 'undefined' ? 1440 : window.innerWidth
  return Math.max(REVIEW_PANEL_MIN, Math.min(800, Math.round(win * 0.65)))
}

export function clampPanel(width: number) {
  return Math.round(Math.min(panelMax(), Math.max(REVIEW_PANEL_MIN, width)))
}

function storedPanel() {
  try {
    const n = Number(localStorage.getItem(PANEL_KEY))
    return n ? clampPanel(n) : REVIEW_PANEL_W
  } catch {
    return REVIEW_PANEL_W
  }
}

export const useReviewPanel = create<{ width: number }>(() => ({ width: storedPanel() }))

export function setPanelWidth(width: number, keep = false) {
  const w = clampPanel(width)
  useReviewPanel.setState({ width: w })
  if (keep) {
    try {
      localStorage.setItem(PANEL_KEY, String(w))
    } catch {
      /* private mode: the width lasts the visit */
    }
  }
}

/** the sidebar floats this far in from the canvas's right edge (and 8px from its top and bottom, as the tabs) */
export const PANEL_GAP = 12

/** room at the top for the tab with the project's name (8px down, 36px tall) */
export const REVIEW_TOP_INSET = 52

/** the stage's insets for the sidebar as wide as it is now, read when a fit is worked out */
export function reviewInsets(): StageInsets {
  return { top: REVIEW_TOP_INSET, right: useReviewPanel.getState().width + PANEL_GAP, bottom: 0, left: 0 }
}

/** the same, following the sidebar as it is dragged */
export function useReviewInsets(): StageInsets {
  const right = useReviewPanel((s) => s.width)
  return useMemo(() => ({ top: REVIEW_TOP_INSET, right: right + PANEL_GAP, bottom: 0, left: 0 }), [right])
}

/** the most a level's fit zooms in: a test's HTML at its own size, never blown up. The camera's glide
 *  (Stage's fly-to a box), the first overview and the level a camera reads as all fit with it, so a
 *  camera that lands on a level always reads as that level. */
export const REVIEW_FIT_MAX_ZOOM = 1
/** how far out review mode zooms: under doop's own floor (0.08), so a big map fits on screen */
export const REVIEW_MIN_ZOOM = 0.02

/** what floats over the canvas (the name tab, the zoom buttons): a white box, a hairline and a soft drop */
export const FLOATING =
  'border border-ps-border bg-ps-surface shadow-[0_1px_2px_rgba(0,0,0,0.08),0_4px_12px_rgba(0,0,0,0.1)]'
