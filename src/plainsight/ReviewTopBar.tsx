/* plainsight review mode: a tab in the canvas's top-left corner with the project's name and how far
   its review has come (the tests accepted, of all of them, and a bar), on the line of the sidebar's
   breadcrumb. The stage's top inset (REVIEW_INSETS) keeps fits and zooms clear of it. */
import { useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { focusedParts, goApp, goGroup, useReviewFocus } from './reviewFocus'
import { useReviewModel, type ReviewModel } from './reviewModel'
import { CHROME, FLOATING, SHOW_ROOM, panelRoom, useReviewPanel } from './reviewLayout'

/* what the tab shows, from all of it down: as the room left of the sidebar narrows, the bar goes,
   then the words "tests accepted" (still read out), then the name is cut short (never under
   NAME_MIN), and last the count goes (still read out), so the name always shows */
type Fit = 'all' | 'no-bar' | 'short' | 'cut' | 'name'
const NAME_MIN = 64

export function ReviewTopBar() {
  const model = useReviewModel()
  /* with the sidebar hidden, its "Show sidebar" button sits in the card's top-right corner */
  const panel = useReviewPanel((s) => (s.open ? panelRoom(s) : SHOW_ROOM))
  const room = useRef<HTMLDivElement>(null)
  const ruler = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState<Fit>('all')
  const title = model?.title
  const total = model?.tests.length ?? 0
  const accepted = model?.accepted ?? 0
  /* the steps are measured on an unseen copy of the whole tab, so they follow the name and the count */
  useLayoutEffect(() => {
    const el = room.current
    const copy = ruler.current
    if (!el || !copy) return
    const width = (part: string) => copy.querySelector(`[data-part="${part}"]`)?.getBoundingClientRect().width ?? 0
    const check = () => {
      const all = copy.getBoundingClientRect().width
      const noBar = all - width('bar') - 12
      const short = noBar - width('words')
      const cut = short - width('name') + Math.min(width('name'), NAME_MIN)
      const space = el.clientWidth
      setFit(
        all <= space ? 'all' : noBar <= space ? 'no-bar' : short <= space ? 'short' : cut <= space ? 'cut' : 'name',
      )
    }
    check()
    const observer = new ResizeObserver(check)
    observer.observe(el)
    return () => observer.disconnect()
  }, [title, total, accepted])
  if (!model) return null
  return (
    <div
      ref={room}
      className="pointer-events-none absolute top-4 left-5 z-40"
      style={{ width: `calc(100% - ${panel + CHROME + 40}px)` }}
    >
      <div className="flex max-w-full items-center gap-2">
        <Tab title={model.title} total={total} accepted={accepted} fit={fit} />
        <Crumbs model={model} />
      </div>
      <div ref={ruler} aria-hidden className="invisible absolute top-0 left-0 w-max">
        <Tab title={model.title} total={total} accepted={accepted} fit="all" />
      </div>
    </div>
  )
}

function Tab({ title, total, accepted, fit }: { title: string; total: number; accepted: number; fit: Fit }) {
  const hidden = (shown: boolean): string | undefined => (shown ? undefined : 'sr-only')
  return (
    <header
      className={cn('pointer-events-auto flex h-9 w-fit max-w-full items-center gap-3 rounded-[8px] px-3.5', FLOATING)}
    >
      <h1
        data-part="name"
        className="min-w-0 truncate text-[13px] leading-5 font-semibold text-ps-text"
        style={fit === 'cut' ? { minWidth: NAME_MIN } : undefined}
      >
        {title}
      </h1>
      {fit !== 'name' && <span aria-hidden className="h-4 w-px shrink-0 bg-ps-border" />}
      <p className={cn('shrink-0 text-[13px] leading-5 whitespace-nowrap text-ps-secondary', hidden(fit !== 'name'))}>
        <span className="font-semibold text-ps-text tabular-nums">{accepted}</span> of{' '}
        <span className="tabular-nums">{total}</span>
        <span data-part="words" className={hidden(fit === 'all' || fit === 'no-bar')}>
          {' '}
          tests accepted
        </span>
      </p>
      {fit === 'all' && (
        <div
          data-part="bar"
          role="progressbar"
          aria-label="Tests accepted"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={accepted}
          className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-ps-track"
        >
          <div
            className="h-full w-full rounded-full bg-ps-text transition-transform duration-[250ms] ease-out-quint"
            style={{
              transform: `translateX(-${100 - (total ? (accepted / total) * 100 : 0)}%)`,
            }}
          />
        </div>
      )}
    </header>
  )
}

/* the way back up, next to the tab once a group or a test is in focus: each level above the one in
   focus is a button that flies back to it; the one in focus is plain text. A crumb sits 4px in from
   the bar's 8px corners, so its own are 4px. The text is cut short inside the crumb, not on it, so a
   button's hit area can reach past its edge (to 40px tall) without being clipped. */
const crumb = 'flex h-7 min-w-0 max-w-60 items-center rounded-[4px] px-2 text-[13px] leading-5'
const crumbButton = cn(
  crumb,
  'relative text-ps-secondary transition-[background-color,color,scale] duration-[120ms] before:absolute before:inset-x-0 before:-inset-y-1.5 hover:bg-ps-soft hover:text-ps-text active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-ps-focus',
)

function Crumbs({ model }: { model: ReviewModel }) {
  const focus = useReviewFocus((s) => s.focus)
  const { level, group, test } = focusedParts(model, focus)
  if (level === 'app' || !group) return null
  const sep = (
    <span aria-hidden className="shrink-0 text-[13px] text-ps-control">
      ›
    </span>
  )
  return (
    <nav
      aria-label="Breadcrumb"
      className={cn('pointer-events-auto flex h-9 min-w-0 items-center gap-0.5 rounded-[8px] px-1', FLOATING)}
    >
      <button type="button" className={cn(crumbButton, 'shrink-0')} onClick={() => goApp(model)}>
        All tests
      </button>
      {sep}
      {test ? (
        <button type="button" title={group.title} className={crumbButton} onClick={() => goGroup(model, group.id)}>
          <span className="truncate">{group.title}</span>
        </button>
      ) : (
        <span aria-current="location" title={group.title} className={cn(crumb, 'font-semibold text-ps-text')}>
          <span className="truncate">{group.title}</span>
        </span>
      )}
      {test && sep}
      {test && (
        <span aria-current="location" title={test.title} className={cn(crumb, 'font-semibold text-ps-text')}>
          <span className="truncate">{test.title}</span>
        </span>
      )}
    </nav>
  )
}
