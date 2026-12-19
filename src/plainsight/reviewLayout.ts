/* plainsight review mode (Canvas.reviewMode): the room its one sidebar takes over the stage, and
   the sidebar's palette. The stage still spans the window; fits and zooms centre in what is left. */
import type { StageInsets } from '../lib/viewFit'

/** the review sidebar down the right edge: breadcrumb and progress, then the level's detail */
export const REVIEW_PANEL_W = 392

export const REVIEW_INSETS: StageInsets = { top: 0, right: REVIEW_PANEL_W, bottom: 0, left: 0 }
