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

const OPEN_KEY = 'plainsight:review-panel-open'

function storedOpen() {
  try {
    return localStorage.getItem(OPEN_KEY) !== 'false'
  } catch {
    return true
  }
}

/** the sidebar's width, and whether it shows: ⌘S (Ctrl+S) hides it and the canvas card takes the
 *  window; the same keys or the card's "Show sidebar" button bring it back. Both are kept. */
export const useReviewPanel = create<{ width: number; open: boolean }>(() => ({
  width: storedPanel(),
  open: storedOpen(),
}))

/** the room the sidebar takes from the window: its width, or none while it is hidden */
export const panelRoom = (s: { width: number; open: boolean }) => (s.open ? s.width : 0)

/** the room the "Show sidebar" button takes at the card's right while the sidebar is hidden */
export const SHOW_ROOM = 48

export function setPanelOpen(open: boolean) {
  useReviewPanel.setState({ open })
  try {
    localStorage.setItem(OPEN_KEY, String(open))
  } catch {
    /* private mode: it lasts the visit */
  }
}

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

/** The window's chrome (ReviewChrome): the sidebar sits in it flush to the right edge, and the canvas
 *  is a rounded card inset this far from the window's top, bottom and left edges, as Dia raises the page. */
export const CHROME = 8

/** room at the top for the tab with the project's name (8px into the card, 36px tall) */
export const REVIEW_TOP_INSET = CHROME + 52

const insets = (panel: number): StageInsets => ({
  top: REVIEW_TOP_INSET,
  right: panel + CHROME,
  bottom: CHROME,
  left: CHROME,
})

/** the stage's insets for the sidebar as wide as it is now, read when a fit is worked out */
export function reviewInsets(): StageInsets {
  return insets(panelRoom(useReviewPanel.getState()))
}

/** the same, following the sidebar as it is dragged */
export function useReviewInsets(): StageInsets {
  const panel = useReviewPanel(panelRoom)
  return useMemo(() => insets(panel), [panel])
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
