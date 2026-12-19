/* plainsight review mode (Canvas.reviewMode): the room its bar and panel take over the stage.
   The stage still spans the window; fits and zooms centre in what is left of it. */
import type { StageInsets } from '../lib/viewFit'

/** the review bar across the top: breadcrumb and progress */
export const REVIEW_BAR_H = 56
/** the review panel down the right edge */
export const REVIEW_PANEL_W = 392

export const REVIEW_INSETS: StageInsets = { top: REVIEW_BAR_H, right: REVIEW_PANEL_W, bottom: 0, left: 0 }
