/* plainsight review mode while it loads. Whether a canvas is a review is known only once the canvas
   arrives from its room, and the review draws only once every frame's HTML is in (enterReview):
   until then a review canvas shows a quiet light screen, not doop's design chrome (the bar, Layers,
   the tool rail, the agents panel) nor a part-read review. The canvases this browser has seen in
   review mode are remembered by id, so a reload, Back or a second visit knows before the canvas
   arrives; a canvas never opened here shows the editor's loading until it does. */
import { useEffect, useState } from 'react'
import { reviewActive, useStore } from '../lib/store'
import { useReviewReady } from './reviewFocus'

const KEY = 'plainsight:review-canvases'
/** the most canvases remembered; the oldest go first */
const KEEP = 100

function remembered(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function remember(canvasId: string, review: boolean) {
  const ids = remembered().filter((id) => id !== canvasId)
  if (review) ids.push(canvasId)
  try {
    localStorage.setItem(KEY, JSON.stringify(ids.slice(-KEEP)))
  } catch {
    /* a reload shows the editor's loading first, as on a first visit */
  }
}

/** `?review=off` shows the design tools (reviewActive), so it loads as the editor does */
const reviewOff = () => new URLSearchParams(location.search).get('review') === 'off'

/** For CanvasPage: `chrome` false while a review canvas (or one remembered as one) loads or shows,
 *  so the design chrome stays hidden; `loading` while the review is not ready to draw. */
export function useReviewShell(canvasId: string): { chrome: boolean; loading: boolean } {
  const review = useStore(reviewActive)
  const mode = useStore((s) => (s.canvas?.id === canvasId ? !!s.canvas.reviewMode : null))
  const ready = useReviewReady()
  const [hinted] = useState(() => !reviewOff() && remembered().includes(canvasId))
  useEffect(() => {
    if (mode !== null) remember(canvasId, mode)
  }, [canvasId, mode])
  const expecting = mode === null && hinted
  if (expecting) return { chrome: false, loading: true }
  return { chrome: !review, loading: review && mode !== null && !ready }
}

/** the light screen a review canvas shows until its review draws: the review's own page colour, and
 *  after a moment a quiet word, so a quick load is only a blink of grey */
export function ReviewLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 top-[var(--app-inset,0px)] z-50 grid place-items-center bg-ps-page"
    >
      <p className="animate-[ps-loading-in_200ms_ease-out_600ms_both] text-[13px] text-ps-secondary">
        Loading the review…
      </p>
    </div>
  )
}
