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
 *  after a moment three small test cards that light up in turn over a quiet word, so a quick load is
 *  only a blink of grey. With reduced motion the cards stay still. */
export function ReviewLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 top-[var(--app-inset,0px)] z-50 grid place-items-center bg-ps-page"
    >
      <div className="grid animate-[ps-loading-in_200ms_ease-out_600ms_both] justify-items-center gap-3">
        <div aria-hidden className="flex gap-1.5">
          {[0, 160, 320].map((delay) => (
            <span
              key={delay}
              className="h-3.5 w-[22px] animate-[ps-loading-card_1200ms_ease-in-out_infinite] rounded-[3px] border border-ps-border bg-ps-surface motion-reduce:animate-none"
              style={{ animationDelay: `${delay}ms` }}
            />
          ))}
        </div>
        <p className="text-[13px] text-ps-secondary">Loading the review…</p>
      </div>
    </div>
  )
}
