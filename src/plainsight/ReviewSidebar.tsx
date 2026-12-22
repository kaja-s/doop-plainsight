/* plainsight review mode's one sidebar, down the right edge: what the level in focus needs (the app, a
   group, a test) under a heading that names it (the breadcrumb and the progress are on the name tab,
   ReviewTopBar). As Dia's, the sidebar is the window's own tinted chrome, flush to the edge, and the
   canvas is the one raised card inset in it (ReviewChrome); rows are quiet text on the chrome, the one
   you're on a white pill, and a test's detail its own white card.
   Clicking in it moves the canvas; moving the canvas moves it (reviewFocus.ts). */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftIcon, ArrowRightIcon, MinusIcon, PanelExpandRightIcon, PlusIcon } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { clusterColors } from './reviewClusters'
import type { ReviewStatus } from '../../shared/reviewStatus'
import { MAX_REVIEW_NOTE } from '../../shared/reviewStatus'
import type { FrameApproval } from '../../shared/types'
import { authClient } from '../lib/auth'
import { MOD_KEY, isMenuTarget, pressedKey } from '../lib/keys'
import { useStore } from '../lib/store'
import { moveTests, useSaving, type ReviewMove } from './reviewActions'
import { onReviewClick } from './reviewClick'
import {
  clickAt,
  dropMoves,
  focusedParts,
  goApp,
  goArea,
  goGroup,
  goTest,
  goUp,
  startMove,
  useFollowCamera,
  useReviewFocus,
  useReviewReady,
} from './reviewFocus'
import {
  STALE,
  useReviewModel,
  useReviewView,
  type ReviewGroup,
  type ReviewModel,
  type ReviewTest,
} from './reviewModel'
import {
  CHROME,
  FLOATING,
  REVIEW_PANEL_MIN,
  REVIEW_PANEL_W,
  panelMax,
  setPanelOpen,
  setPanelWidth,
  useReviewPanel,
} from './reviewLayout'
import { changedLines, responseOf, statesOf, withoutScripts } from './reviewStates'
import { CodeSnippet } from './CodeSnippet'
import { SpecText, testSource } from './reviewText'

/* A move made from the sidebar (a row, a crumb, Accept, Esc) swaps the level under the keyboard:
   the new level takes it on its heading, or on the button it came from (Previous, Next), instead
   of dropping it to the page. A move from the canvas leaves the keyboard where it is. */
type FocusRequest = 'heading' | 'previous' | 'next'
let focusRequest: FocusRequest | null = null

function askFocus(request: FocusRequest) {
  focusRequest = request
}

/** A move from the sidebar: the keyboard goes to where it lands. A move that changes nothing (Esc at
 *  the overview) asks for nothing, or a later move from the canvas would take the keyboard. */
function moveFromSidebar(request: FocusRequest, go: () => void) {
  const before = useReviewFocus.getState().moves
  askFocus(request)
  go()
  if (useReviewFocus.getState().moves === before) focusRequest = null
}

function takeFocus(): FocusRequest | null {
  const request = focusRequest
  focusRequest = null
  return request
}

/** the level's heading, which takes the keyboard when the sidebar moved to it */
function useLevelHeading() {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (takeFocus()) heading.current?.focus()
  }, [])
  return heading
}

/* a heading takes the keyboard only from the sidebar's moves, so it shows no ring */
const levelHeading = 'text-[18px] leading-6 font-semibold text-balance wrap-break-word outline-none'

/** A click on the canvas moves the level (clickAt), and Esc goes one level up. */
function useCanvasClicks(model: ReviewModel | null) {
  /* the areas, and on the map the app's card: a click on one from the overview goes to it */
  const view = useReviewView()
  const areas = useMemo(() => (view?.plan ? [...view.areas, { title: '', box: view.plan.hub }] : view?.areas), [view])
  useEffect(() => {
    if (!model) return
    const review = model
    const offClick = onReviewClick((at) => clickAt(review, at, areas))
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (target?.closest('[data-review-sidebar]')) moveFromSidebar('heading', () => goUp(review))
      else goUp(review)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      offClick()
      window.removeEventListener('keydown', onKey)
    }
  }, [model, areas])
}

/** ⌘S (Ctrl+S) hides the sidebar and shows it again, in place of the browser's Save page. The level
 *  in view is refitted to the room the card has now. The keyboard, if it was in the sidebar, goes to
 *  the "Show sidebar" button, and from there back to the level's heading. */
function useSidebarToggle(model: ReviewModel | null) {
  useEffect(() => {
    if (!model) return
    const review = model
    function onKey(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || pressedKey(e) !== 's') return
      if (e.defaultPrevented || isMenuTarget(e.target)) return
      e.preventDefault()
      if (e.repeat) return
      toggleSidebar(review, !!(e.target as HTMLElement | null)?.closest?.('[data-review-sidebar]'))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [model])
}

/** hide or show the sidebar and refit the level in view to the card's new room */
function toggleSidebar(model: ReviewModel, fromSidebar: boolean) {
  const open = !useReviewPanel.getState().open
  setPanelOpen(open)
  const { level, group, test } = focusedParts(model, useReviewFocus.getState().focus)
  const refit = () =>
    level === 'test' && test
      ? goTest(model, test.testId)
      : level === 'group' && group
        ? goGroup(model, group.id)
        : goApp(model)
  /* the button that brought it back goes away: the keyboard goes on to the level's heading */
  const fromShow = !!document.activeElement?.closest('[data-review-show]')
  refit()
  requestAnimationFrame(() => {
    if (open && fromShow) document.querySelector<HTMLElement>('[data-review-sidebar] h2[tabindex="-1"]')?.focus()
    if (!open && fromSidebar) document.querySelector<HTMLElement>('[data-review-show]')?.focus()
  })
}

/** The keyboard was in the sidebar and what held it went away (a button a save turned off, then
 *  replaced: Accept all, Move back once another tab moved the test back): it goes to the level's
 *  heading, not the page. A click or a Tab out of the sidebar lets it go. */
function useKeepKeyboard(ready: boolean) {
  const aside = useRef<HTMLElement>(null)
  const held = useRef(false)
  useEffect(() => {
    const el = aside.current
    if (!el) return
    const onIn = () => void (held.current = true)
    const onOut = (e: FocusEvent) => {
      const left = e.target as HTMLElement
      /* gone, or turned off while it saves (Chrome drops the keyboard to the page): it was not let go */
      queueMicrotask(() => {
        if (left.isConnected && !left.matches(':disabled') && !el.contains(document.activeElement)) held.current = false
      })
    }
    el.addEventListener('focusin', onIn)
    el.addEventListener('focusout', onOut)
    return () => {
      el.removeEventListener('focusin', onIn)
      el.removeEventListener('focusout', onOut)
    }
  }, [ready])
  useLayoutEffect(() => {
    const active = document.activeElement
    if (held.current && (!active || active === document.body))
      aside.current?.querySelector<HTMLElement>('h2[tabindex="-1"]')?.focus()
  })
  return aside
}

export function ReviewSidebar() {
  const model = useReviewModel()
  const focus = useReviewFocus((s) => s.focus)
  /* nothing until the review has settled on entry: a part-read model would show the wrong level */
  const ready = useReviewReady()
  const review = ready ? model : null
  useFollowCamera(review)
  useCanvasClicks(review)
  useSidebarToggle(review)
  const aside = useKeepKeyboard(!!review)
  const width = useReviewPanel((s) => s.width)
  const open = useReviewPanel((s) => s.open)
  if (!review) return null
  const { group, test } = focusedParts(review, focus)
  return (
    <>
      <ReviewChrome width={open ? width : CHROME} />
      {!open && <ShowSidebar model={review} />}
      {/* hidden, not gone: a note half written in it is still there when it comes back */}
      <aside
        ref={aside}
        aria-label="Review"
        data-review-sidebar
        hidden={!open}
        className="absolute inset-y-0 right-0 z-40 flex max-w-[calc(100%-24px)] flex-col text-ps-text"
        style={{ width }}
      >
        <PanelEdge width={width} />
        {/* long words wrap where they show; the body never scrolls sideways */}
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain ps-2 pe-3 pt-4 pb-8">
          {test ? (
            <TestLevel key={test.testId} model={review} test={test} />
          ) : group ? (
            <GroupLevel key={group.id} model={review} group={group} />
          ) : (
            <AppLevel model={review} />
          )}
        </div>
      </aside>
    </>
  )
}

/** in the card's top-right corner while the sidebar is hidden: brings it back, as ⌘S does */
function ShowSidebar({ model }: { model: ReviewModel }) {
  return (
    <button
      type="button"
      data-review-show
      aria-label="Show sidebar"
      aria-keyshortcuts="Meta+S Control+S"
      title={`Show sidebar (${MOD_KEY}S)`}
      onClick={() => toggleSidebar(model, false)}
      className={cn(
        'absolute top-4 right-5 z-40 grid size-9 place-items-center rounded-[8px] text-ps-text transition-[background-color] duration-[120ms] before:absolute before:-inset-0.5 hover:bg-ps-soft active:bg-ps-track focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-focus',
        FLOATING,
      )}
    >
      <PanelExpandRightIcon size={16} aria-hidden />
    </button>
  )
}

/** The window round the canvas, in the chrome's tint: everything but a rounded card CHROME px in from
 *  the window's top, bottom and left edges and running to the sidebar. Drawn over the stage, as one
 *  wide shadow of the card's hole, and never in the pointer's way. */
function ReviewChrome({ width }: { width: number }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      <div
        className="absolute rounded-[12px] shadow-[0_0_0_1px_rgba(16,24,40,0.08),0_0_0_100vmax_var(--color-ps-chrome)]"
        style={{ top: CHROME, bottom: CHROME, left: CHROME, right: width }}
      />
    </div>
  )
}

/* ---- the levels ---------------------------------------------------------------------------- */

/* The kinds of button: primary confirms (Submit, Accept all); a test's two decisions take their
   status's colour, as on its badge and dot: accept the green, filled as the main action, and flag
   the red, on an outline; tertiary moves on or backs out (Previous, Next, Cancel) and stays quiet.
   Each takes the pointer 4px beyond its top and bottom edges (a hit area of 40px or more), and a
   decision gives a little under the press. */
const button =
  'relative inline-flex items-center justify-center rounded-[8px] font-medium before:absolute before:inset-x-0 before:-inset-y-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-focus disabled:cursor-default disabled:opacity-40'
const decision = 'transition-[scale,background-color] duration-[160ms] ease-out-quint enabled:active:scale-[0.96]'
const primary = cn(
  button,
  decision,
  'min-h-9 gap-2 border border-ps-accent-edge bg-ps-accent px-4 text-[14px] text-ps-text enabled:hover:bg-ps-accent-hover',
)
const accept = cn(
  button,
  decision,
  'min-h-9 gap-2 bg-ps-accepted px-4 text-[14px] text-white enabled:hover:bg-ps-accepted-hover',
)
const flag = cn(
  button,
  decision,
  'min-h-9 gap-2 border border-ps-flagged-edge bg-ps-surface px-4 text-[14px] text-ps-flagged enabled:hover:bg-ps-flagged-soft',
)
const tertiary = cn(
  button,
  'min-h-8 gap-1.5 px-3 text-[13px] text-ps-secondary transition-[background-color,color] duration-[120ms] enabled:hover:bg-ps-soft enabled:hover:text-ps-text',
)
/* a row on the chrome: quiet text, a soft white under the pointer, a white pill for the one you're on */
const row =
  'flex min-h-9 w-full items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-start text-[14px] transition-[background-color,box-shadow] duration-[120ms] hover:bg-ps-chrome-hover focus-visible:outline-2 focus-visible:outline-ps-focus'
const current = 'bg-ps-surface shadow-[0_1px_2px_rgba(16,24,40,0.06),0_1px_3px_rgba(16,24,40,0.08)] hover:bg-ps-surface'
/* the column's one left edge: text, the tiles and the test's card sit on it, in line with the rows' text
   (a row's pill, shown under the pointer or for the one you're on, reaches past it to the column's edge) */
const inset = 'px-2.5'

/** "‹ All tests" over a group, "‹ the group" over a test: one level up, as Esc */
function Back({ model, label }: { model: ReviewModel; label: string }) {
  return (
    <button
      type="button"
      onClick={() => moveFromSidebar('heading', () => goUp(model))}
      className="relative flex h-8 max-w-full items-center gap-1.5 rounded-[8px] px-2 text-[13px] text-ps-secondary transition-[background-color,color] duration-[120ms] before:absolute before:inset-x-0 before:-inset-y-1 hover:bg-ps-chrome-hover hover:text-ps-text focus-visible:outline-2 focus-visible:outline-ps-focus"
    >
      <ArrowLeftIcon size={14} aria-hidden className="shrink-0" />
      <span className="min-w-0 truncate">{label}</span>
    </button>
  )
}

/** the arrows beside Previous and Next, at doop's own hairline stroke */
const ARROW = { size: 14 } as const

function AppLevel({ model }: { model: ReviewModel }) {
  const heading = useLevelHeading()
  /* an area's heading flies the canvas to the area, as its tag on the canvas does */
  const areas = useReviewView()?.areas ?? []
  return (
    <div>
      <div className={inset}>
        <h2 ref={heading} tabIndex={-1} className={levelHeading}>
          {model.title}
        </h2>
        {model.description && (
          <p className="mt-1 text-[14px] leading-[21px] text-pretty text-ps-body">{model.description}</p>
        )}
      </div>
      <Tally tests={model.tests} />
      <div className="mt-2">
        {model.groups.map((g, i) => {
          /* the area's title above its first group */
          const heading = g.areaTitle && g.areaTitle !== model.groups[i - 1]?.areaTitle ? g.areaTitle : ''
          const area = heading ? areas.find((a) => a.title === heading && a.cluster === g.cluster) : undefined
          return (
            <div key={g.id}>
              {heading && (
                <h3 className="mt-4 mb-0.5">
                  <button
                    type="button"
                    disabled={!area}
                    onClick={() => area && goArea(area.box)}
                    className="flex h-7 max-w-full items-center gap-2 rounded-[6px] px-2.5 text-start text-[12.5px] font-medium text-ps-secondary transition-[background-color,color] duration-[120ms] enabled:hover:bg-ps-chrome-hover enabled:hover:text-ps-text focus-visible:outline-2 focus-visible:outline-ps-focus"
                  >
                    <span
                      aria-hidden
                      className="size-[7px] shrink-0 rounded-full"
                      style={{ backgroundColor: clusterColors(g.cluster).edge }}
                    />
                    <span className="min-w-0 truncate">{heading}</span>
                  </button>
                </h3>
              )}
              <button
                type="button"
                onClick={() => moveFromSidebar('heading', () => goGroup(model, g.id))}
                className={row}
              >
                <span
                  aria-hidden
                  className="size-4 shrink-0 rounded-[4px] border border-black/[0.08]"
                  style={{ backgroundColor: clusterColors(g.cluster).selected }}
                />
                <span className="min-w-0 flex-1 wrap-break-word">{g.title}</span>
                <Count
                  accepted={g.accepted}
                  total={g.tests.length}
                  flagged={g.tests.filter((t) => t.status === 'flagged').length}
                />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** A group's count on its row, quiet: a red dot and how many are flagged, if any, then accepted of all
 *  (in the accepted green once all are). */
function Count({ accepted, total, flagged = 0 }: { accepted: number; total: number; flagged?: number }) {
  const done = total > 0 && accepted === total
  return (
    <span
      className="flex shrink-0 items-center gap-2.5 text-[12px] tabular-nums"
      aria-label={`${flagged ? `${flagged} flagged, ` : ''}${accepted} of ${total} accepted`}
    >
      {flagged > 0 && (
        <span aria-hidden className="flex items-center gap-1 font-medium text-ps-flagged">
          <span className="size-1.5 rounded-full bg-ps-flagged" />
          {flagged}
        </span>
      )}
      <span aria-hidden className={done ? 'font-medium text-ps-accepted-ink' : 'text-ps-secondary'}>
        {accepted}/{total}
      </span>
    </span>
  )
}

/** How many of these tests are still to review, accepted and flagged: three figures in a row. */
function Tally({ tests }: { tests: ReviewTest[] }) {
  const count = (status: ReviewStatus) => tests.filter((t) => t.status === status).length
  return (
    <dl className="mx-2.5 mt-3 grid grid-cols-3 gap-1.5">
      {(['to-review', 'accepted', 'flagged'] as const).map((status) => (
        <div key={status} className="rounded-[10px] bg-ps-chrome-hover px-2.5 py-2">
          <dt className="flex items-center gap-1.5 text-[12px] leading-4 text-ps-secondary">
            <StatusDot status={status} />
            {STATUS_LABEL[status]}
          </dt>
          <dd
            className={cn(
              'mt-0.5 text-[18px] leading-6 font-semibold tabular-nums',
              status === 'flagged' && count(status) > 0 ? 'text-ps-flagged' : 'text-ps-text',
            )}
          >
            {count(status)}
          </dd>
        </div>
      ))}
    </dl>
  )
}

const STATUS_LABEL: Record<ReviewStatus, string> = {
  'to-review': 'To review',
  accepted: 'Accepted',
  flagged: 'Flagged',
}

function StatusDot({ status }: { status: ReviewStatus }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block size-2.5 shrink-0 rounded-full',
        status === 'accepted' && 'bg-ps-accepted',
        status === 'flagged' && 'bg-ps-flagged',
        status === 'to-review' && 'border-[1.5px] border-ps-control',
      )}
    />
  )
}

function GroupLevel({ model, group }: { model: ReviewModel; group: ReviewGroup }) {
  const toReview = group.tests.filter((t) => t.status === 'to-review')
  const flagged = group.tests.filter((t) => t.status === 'flagged').length
  const busy = useSaving((s) => toReview.some((t) => s.frames[t.frameId]))
  /* the statuses move as Accept all lands, so only the connection clears its error */
  const [error, setError] = useSaveError('')
  const heading = useLevelHeading()
  async function acceptAll() {
    setError(null)
    setError(await moveTests(toReview, { to: 'accepted' }))
  }
  return (
    <div>
      <Back model={model} label="All tests" />
      <div className={cn(inset, 'mt-1')}>
        <h2 ref={heading} tabIndex={-1} className={levelHeading}>
          {group.title}
        </h2>
        {group.description && (
          <p className="mt-1 text-[14px] leading-[21px] text-pretty text-ps-body">{group.description}</p>
        )}
      </div>
      <Tally tests={group.tests} />
      <div className={cn(inset, 'mt-4')}>
        {toReview.length > 0 ? (
          <button type="button" className={primary} disabled={busy} onClick={acceptAll}>
            Accept all {toReview.length}
          </button>
        ) : (
          /* all accepted is a success, in the accepted green; done with some flagged is not */
          <p
            className={cn(
              'text-[13px] leading-5',
              flagged
                ? 'text-ps-secondary'
                : 'rounded-[8px] bg-ps-accepted-soft px-3 py-2 font-medium text-ps-accepted-ink',
            )}
          >
            {flagged ? 'Nothing left to review.' : 'Every test here is accepted.'}
          </p>
        )}
        {toReview.length > 0 && flagged > 0 && (
          <p className="mt-2 text-[12px] text-ps-secondary">Flagged tests stay flagged.</p>
        )}
        {error && <p className="mt-2 text-[13px] text-ps-flagged">{error}</p>}
      </div>
      <ul className="mt-4 grid gap-0.5">
        {group.tests.map((t) => (
          <li key={t.testId}>
            <TestRow model={model} test={t} />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** a test on the chrome: its status dot, its title, its status in words; the one open a white pill */
function TestRow({ model, test, open }: { model: ReviewModel; test: ReviewTest; open?: boolean }) {
  return (
    <button
      type="button"
      aria-current={open || undefined}
      onClick={() => moveFromSidebar('heading', () => goTest(model, test.testId))}
      className={cn(row, open && current)}
    >
      <StatusDot status={test.status} />
      <span className="min-w-0 flex-1 wrap-break-word">{test.title}</span>
      <span className="shrink-0 text-[12px] text-ps-secondary">{STATUS_LABEL[test.status]}</span>
    </button>
  )
}

/** how long a flag just saved stays on screen before the next test */
const FLAG_READ_MS = 1800

function TestLevel({ model, test }: { model: ReviewModel; test: ReviewTest }) {
  const index = model.tests.findIndex((t) => t.testId === test.testId)
  const previous = model.tests[index - 1]
  const next = model.tests[index + 1]
  const [flagging, setFlagging] = useState(false)
  const [note, setNote] = useState('')
  /* a flag just saved: the reviewer reads it back here before the sidebar moves on to the next test */
  const [movingOn, setMovingOn] = useState(false)
  /* a save of this test on its way, from here or from before the reviewer went away and came back */
  const busy = useSaving((s) => !!s.frames[test.frameId])
  const [error, setError] = useSaveError(test.status)
  const userId = authClient.useSession().data?.user.id
  const flagButton = useRef<HTMLButtonElement>(null)
  const previousButton = useRef<HTMLButtonElement>(null)
  const nextButton = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const request = takeFocus()
    if (!request) return
    const button = request === 'previous' ? previousButton.current : request === 'next' ? nextButton.current : null
    ;(button && !button.disabled ? button : heading.current)?.focus()
  }, [])

  /* Accept and Submit go on to the next test; moving back to review stays */
  async function move(to: ReviewMove) {
    /* one save at a time: a second press, or ⌘Enter twice, before the first lands would only conflict */
    if (useSaving.getState().frames[test.frameId]) return
    /* the reviewer moves elsewhere while it saves (even away and back), or asks for another move: they
       stay where they are */
    const current = startMove()
    setError(null)
    const failed = await moveTests([test], to)
    setError(failed)
    if (failed || !current()) return
    setFlagging(false)
    if (next && to.to === 'flagged') {
      /* the flag shows as written first (its note, below), then the next test */
      setMovingOn(true)
      heading.current?.focus()
      await new Promise((done) => setTimeout(done, FLAG_READ_MS))
      setMovingOn(false)
      if (current()) moveFromSidebar('heading', () => goTest(model, next.testId))
    } else if (next && to.to !== 'to-review') moveFromSidebar('heading', () => goTest(model, next.testId))
    else heading.current?.focus()
  }

  function cancelFlag() {
    dropMoves()
    setFlagging(false)
    requestAnimationFrame(() => flagButton.current?.focus())
  }

  function go(request: FocusRequest, to: ReviewTest | undefined) {
    if (to) moveFromSidebar(request, () => goTest(model, to.testId))
  }

  const states = statesOf(test.html)
  const after = states.at(-1)
  /* an API test's result is a response: shown as code, the lines its step changed marked */
  const response = after ? responseOf(after.html) : null
  const before = states.length > 1 ? responseOf(states.at(-2)!.html) : null
  const source = testSource(test.testId)
  /* the test's group, for the way back and the rows round it */
  const group = model.groups.find((g) => g.tests.some((t) => t.testId === test.testId))
  const at = group ? group.tests.findIndex((t) => t.testId === test.testId) : -1
  const around = group ? group.tests.slice(Math.max(0, at - 1), at + 2) : []
  return (
    <div>
      {group && <Back model={model} label={group.title} />}
      {around.length > 1 && (
        <ul className="mt-1 grid gap-0.5">
          {around.map((t) => (
            <li key={t.testId}>
              <TestRow model={model} test={t} open={t.testId === test.testId} />
            </li>
          ))}
        </ul>
      )}
      <section
        aria-label="The test"
        className="mx-2.5 mt-2 rounded-[12px] bg-ps-surface p-4 shadow-[0_1px_2px_rgba(16,24,40,0.06),0_1px_3px_rgba(16,24,40,0.08)]"
      >
        <div className="flex items-start gap-3">
          <h2 ref={heading} tabIndex={-1} className={cn(levelHeading, 'min-w-0 flex-1')}>
            {test.title}
          </h2>
          <StatusChip status={test.status} />
        </div>
        {response && (
          <div className="mt-4">
            <CodeSnippet
              label="Expected response"
              path={response.path}
              text={response.text}
              json={response.json}
              changed={changedLines(before?.text, response.text)}
            />
          </div>
        )}
        {after && !response && (
          <figure className="mt-4">
            <figcaption className="mb-1.5 text-[12px] font-semibold text-ps-secondary">Expected result</figcaption>
            <StateThumbnail html={after.html} width={after.width} height={after.height} label="Expected result" />
          </figure>
        )}
        {test.summary && (
          <p className="mt-4 text-[14px] leading-[21px] text-pretty wrap-break-word text-ps-body">{test.summary}</p>
        )}
        {test.status === 'flagged' && test.approval?.note && (
          <Note label={flagLabel(test.approval, userId)} text={test.approval.note} />
        )}
        {/* read out, and shown, while the flag just saved waits before the next test */}
        <p role="status" className="mt-2 text-[13px] text-ps-secondary empty:hidden">
          {movingOn ? 'Flagged. Moving to the next test…' : ''}
        </p>
        {test.status === 'to-review' && test.approval?.reopened && test.approval.note && (
          <Note label={earlierFlagLabel(test.approval, userId)} text={test.approval.note} />
        )}
        {test.stale && (
          <p className="mt-4 rounded-[8px] bg-ps-stale-soft px-3 py-2 text-[13px] text-ps-stale-ink">{STALE}</p>
        )}

        {flagging ? (
          <form
            className="mt-5"
            onSubmit={(e) => {
              e.preventDefault()
              if (note.trim() && !busy) void move({ to: 'flagged', note })
            }}
          >
            <label htmlFor="review-note" className="text-[13px] font-medium">
              Review of the functionality
            </label>
            <textarea
              id="review-note"
              autoFocus
              value={note}
              maxLength={MAX_REVIEW_NOTE}
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => {
                /* Esc backs out of the note only, not a level up (useCanvasClicks skips a textarea) */
                if (e.key === 'Escape') {
                  e.preventDefault()
                  cancelFlag()
                } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault()
                  e.currentTarget.form?.requestSubmit()
                }
              }}
              aria-describedby="review-note-keys"
              placeholder="Expected result, actual result"
              rows={4}
              className="mt-1.5 w-full resize-y rounded-[8px] border border-ps-control bg-ps-surface px-3 py-2 text-[14px] leading-5 outline-none focus:border-ps-flagged"
            />
            <div className="mt-2 flex items-center gap-3">
              <button type="submit" className={primary} disabled={busy || !note.trim()}>
                Submit
              </button>
              <button type="button" className={tertiary} onClick={cancelFlag}>
                Cancel
              </button>
              <span id="review-note-keys" className="ms-auto text-[12px] text-ps-secondary">
                {MOD_KEY}Enter to submit
              </span>
            </div>
          </form>
        ) : (
          <div className="mt-5 flex gap-3">
            <button
              type="button"
              className={cn(accept, 'flex-1')}
              disabled={busy || test.status === 'accepted'}
              onClick={() => void move({ to: 'accepted' })}
            >
              {test.status === 'accepted' ? 'Accepted' : 'Accept'}
            </button>
            <button
              ref={flagButton}
              type="button"
              className={cn(flag, 'flex-1')}
              disabled={busy}
              onClick={() => {
                setNote(test.status === 'flagged' ? (test.approval?.note ?? '') : '')
                setFlagging(true)
              }}
            >
              {test.status === 'flagged' ? 'Edit flag' : 'Flag'}
            </button>
          </div>
        )}
        {!flagging && test.status !== 'to-review' && (
          /* undoes the decision; a flag's note goes with it, as the server keeps none on a plain review */
          <button
            type="button"
            className={cn(tertiary, '-ms-3 mt-2')}
            disabled={busy}
            onClick={() => void move({ to: 'to-review' })}
          >
            Move back to review
          </button>
        )}
        {error && <p className="mt-2 text-[13px] text-ps-flagged">{error}</p>}

        {/* the row sits out by the buttons' padding, so the arrows line up with the column's edges */}
        <div className="-mx-2.5 mt-4 flex items-center justify-between">
          <button
            type="button"
            ref={previousButton}
            className={cn(tertiary, 'ps-2.5')}
            disabled={!previous}
            onClick={() => go('previous', previous)}
          >
            <ArrowLeftIcon {...ARROW} />
            Previous test
          </button>
          <button
            type="button"
            ref={nextButton}
            className={cn(tertiary, 'pe-2.5')}
            disabled={!next}
            onClick={() => go('next', next)}
          >
            Next test
            <ArrowRightIcon {...ARROW} />
          </button>
        </div>

        {/* the test as the spec writes it: closed at first, a quiet "+ Read the test" that turns to a minus
          when open */}
        <details className="group mt-6 border-t border-ps-border">
          <summary className="mt-2 inline-flex h-10 cursor-pointer list-none items-center gap-1.5 rounded-[4px] text-[14px] text-ps-secondary transition-[color] duration-[120ms] select-none hover:text-ps-text focus-visible:outline-2 focus-visible:outline-ps-focus [&::-webkit-details-marker]:hidden">
            <PlusIcon size={14} aria-hidden className="shrink-0 group-open:hidden" />
            <MinusIcon size={14} aria-hidden className="hidden shrink-0 group-open:block" />
            Read the test
          </summary>
          <div className="mt-3 text-[14px] leading-[21px]">
            {test.description && (
              <p>
                <SpecText text={test.description} />
              </p>
            )}
            {test.steps.length > 0 && (
              <ol className="mt-2 list-decimal ps-5">
                {test.steps.map((step, i) => (
                  <li key={i}>
                    <SpecText text={step} />
                  </li>
                ))}
              </ol>
            )}
            {test.action && (
              <p className="mt-3 text-[13px] text-ps-secondary">
                Action under test: <span className="text-ps-text">{test.action}</span>
              </p>
            )}
            {source && (
              <p className="mt-3 font-mono text-[12px] text-ps-secondary">
                {source.file} {source.heading}
              </p>
            )}
          </div>
        </details>
      </section>
    </div>
  )
}

/* the save's error, until it no longer holds: the next move clears it, and so do the connection
   coming back (the canvas's socket, or the browser back online) and, for a test, its status
   changing under it (another reviewer, an agent) */
function useSaveError(status: string) {
  const connected = useStore((s) => s.connected)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const online = () => setError(null)
    window.addEventListener('online', online)
    return () => window.removeEventListener('online', online)
  }, [])
  const [seen, setSeen] = useState({ connected, status })
  if (seen.connected !== connected || seen.status !== status) {
    setSeen({ connected, status })
    if (error && (status !== seen.status || connected)) setError(null)
  }
  return [error, setError] as const
}

/** whose flag a note is: "Your flag", or the flagger's name when it is someone else's */
/** a flag on a test that has changed since (so it is back to review): whose, and that it was on the
 *  version before */
function earlierFlagLabel(approval: FrameApproval, userId: string | undefined) {
  if (userId && approval.approvedByUserId === userId) return 'You flagged an earlier version of this test'
  return approval.approvedBy
    ? `${approval.approvedBy} flagged an earlier version of this test`
    : 'Flagged on an earlier version of this test'
}

function flagLabel(approval: FrameApproval, userId: string | undefined) {
  if (userId && approval.approvedByUserId === userId) return 'Your flag'
  return approval.approvedBy ? `Flag from ${approval.approvedBy}` : 'Flag'
}

function StatusChip({ status }: { status: ReviewStatus }) {
  return (
    <span className="mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-[4px] border border-ps-border bg-ps-surface px-2.5 py-0.5 text-[12px] font-medium">
      <StatusDot status={status} />
      {STATUS_LABEL[status]}
    </span>
  )
}

function Note({ label, text }: { label: string; text: string }) {
  return (
    <div className="mt-4 rounded-[8px] border border-ps-flagged-edge bg-ps-flagged-soft px-3 py-2">
      <p className="text-[12px] font-semibold text-ps-flagged-ink">{label}</p>
      <p className="mt-0.5 text-[14px] leading-5 text-pretty wrap-anywhere whitespace-pre-wrap">{text}</p>
    </div>
  )
}

/** A state at one fixed size, whatever the sidebar's width: half its own size (a 1440×900 laptop
 *  screen shows 720 wide, as on the canvas), or less if even the widest sidebar can't hold that. A
 *  wider sidebar shows more of it, never bigger type; what doesn't fit scrolls sideways. Its own HTML
 *  in a sandboxed frame, inert, cut to one screen's height (16:10) like the canvas. */
function StateThumbnail({
  html,
  width,
  height,
  label,
}: {
  html: string
  width: number
  height: number
  label: string
}) {
  /* the whole screen, as wide as the test card's column (the sidebar's 8px and 12px, the card's 16px each side): a wider
     sidebar shows it bigger; the sidebar's own text keeps its size */
  const room = useReviewPanel((s) => s.width) - 52
  const scale = Math.min(0.5, room / width)
  const screen = Math.min(height, Math.round((width * 10) / 16))
  const stillHtml = useMemo(() => withoutScripts(html), [html])
  return (
    <div
      className="w-fit max-w-full overflow-hidden rounded-[8px] bg-ps-surface outline-1 -outline-offset-1 outline-black/10"
      style={{ height: Math.round(screen * scale) }}
    >
      <div style={{ width: Math.round(width * scale), height: Math.round(screen * scale) }} className="overflow-hidden">
        <iframe
          sandbox=""
          title={label}
          srcDoc={stillHtml}
          tabIndex={-1}
          className="pointer-events-none block origin-top-left border-0"
          style={{ width, height: screen, transform: `scale(${scale})` }}
        />
      </div>
    </div>
  )
}

/** the sidebar's left edge, dragged to make it wider or narrower: a 9px strip over the hairline that
 *  shows a line under the pointer and while held. Arrow keys move it 16px (Shift: 64px), Home and End
 *  go to the bounds, and a double click puts it back. The width is kept once the drag ends. */
function PanelEdge({ width }: { width: number }) {
  const [held, setHeld] = useState(false)
  const start = useRef<{ x: number; width: number } | null>(null)
  useEffect(() => {
    /* a narrower window takes the sidebar in with it */
    const fit = () => setPanelWidth(useReviewPanel.getState().width)
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Sidebar width"
      aria-valuenow={width}
      aria-valuemin={REVIEW_PANEL_MIN}
      aria-valuemax={panelMax()}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      className="group absolute inset-y-0 -left-[5px] z-10 w-[9px] cursor-col-resize touch-none outline-none"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        start.current = { x: e.clientX, width }
        setHeld(true)
      }}
      onPointerMove={(e) => {
        if (!start.current) return
        /* the edge is on the left: moving it left makes the sidebar wider */
        setPanelWidth(start.current.width + start.current.x - e.clientX)
      }}
      onPointerUp={() => {
        if (!start.current) return
        start.current = null
        setHeld(false)
        setPanelWidth(useReviewPanel.getState().width, true)
      }}
      onPointerCancel={() => {
        start.current = null
        setHeld(false)
      }}
      onDoubleClick={() => setPanelWidth(REVIEW_PANEL_W, true)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 64 : 16
        const to =
          e.key === 'ArrowLeft'
            ? width + step
            : e.key === 'ArrowRight'
              ? width - step
              : e.key === 'Home'
                ? REVIEW_PANEL_MIN
                : e.key === 'End'
                  ? panelMax()
                  : null
        if (to === null) return
        e.preventDefault()
        setPanelWidth(to, true)
      }}
    >
      <span
        aria-hidden
        className={cn(
          /* a grip on the card's edge, not a line down it: the card's corners are round */
          'absolute top-1/2 left-[2px] h-10 w-[5px] -translate-y-1/2 rounded-full transition-[background-color,height] duration-[150ms] ease-out',
          held ? 'h-14 bg-ps-text' : 'bg-transparent group-hover:bg-ps-control group-focus-visible:bg-ps-focus',
        )}
      />
    </div>
  )
}
