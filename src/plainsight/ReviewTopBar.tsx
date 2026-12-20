/* plainsight review mode: a tab in the canvas's top-left corner with the project's name and how far
   its review has come (the tests accepted, of all of them, and a bar), on the line of the sidebar's
   breadcrumb. The stage's top inset (REVIEW_INSETS) keeps fits and zooms clear of it. */
import { cn } from '@/lib/utils'
import { useReviewModel } from './reviewModel'
import { FLOATING, REVIEW_PANEL_W } from './reviewLayout'

export function ReviewTopBar() {
  const model = useReviewModel()
  if (!model) return null
  const total = model.tests.length
  const accepted = model.accepted
  /* the room left of the sidebar is the container: as it narrows, the bar goes, then the words
     "tests accepted" (still read out), before the name is cut short */
  return (
    <div
      className="pointer-events-none absolute top-2 left-3 z-40 @container"
      style={{ width: `calc(100% - ${REVIEW_PANEL_W + 24}px)` }}
    >
      <header
        className={cn(
          'pointer-events-auto flex h-9 w-fit max-w-full items-center gap-3 rounded-[8px] px-3.5',
          FLOATING,
        )}
      >
        <h1 className="min-w-0 truncate text-[13px] leading-5 font-semibold text-ps-text">{model.title}</h1>
        <span aria-hidden className="h-4 w-px shrink-0 bg-ps-border" />
        <p className="shrink-0 text-[13px] leading-5 whitespace-nowrap text-ps-secondary">
          <span className="font-semibold text-ps-text tabular-nums">{accepted}</span> of{' '}
          <span className="tabular-nums">{total}</span>
          <span className="@max-[300px]:sr-only"> tests accepted</span>
        </p>
        <div
          role="progressbar"
          aria-label="Tests accepted"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={accepted}
          className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-ps-track @max-[400px]:hidden"
        >
          <div
            className="h-full w-full rounded-full bg-ps-text transition-transform duration-[250ms] ease-out-quint"
            style={{ transform: `translateX(-${100 - (total ? (accepted / total) * 100 : 0)}%)` }}
          />
        </div>
      </header>
    </div>
  )
}
