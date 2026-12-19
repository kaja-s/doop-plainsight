/* plainsight review mode: a click on the canvas (a press that did not pan) goes to the review
   panel, which works out what was clicked from the world point. The stage reports it here. */

type Point = { x: number; y: number }
let handler: ((at: Point) => void) | null = null

/** The review panel listens while it is open; returns the unsubscribe. */
export function onReviewClick(fn: (at: Point) => void): () => void {
  handler = fn
  return () => {
    if (handler === fn) handler = null
  }
}

/** The stage reports a click at a world point. */
export function reviewClickAt(at: Point): void {
  handler?.(at)
}
