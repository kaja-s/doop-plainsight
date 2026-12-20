/* plainsight review mode's one sidebar, down the right edge: the breadcrumb and the progress on
   top, then what the level in focus needs (the app, a group, a test). Clicking in it moves the
   canvas; moving the canvas moves it (reviewFocus.ts). */
import { useEffect, useRef, useState } from 'react'
import { ArrowLeftIcon, ArrowRightIcon } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import type { ReviewStatus } from '../../shared/reviewStatus'
import { MAX_REVIEW_NOTE } from '../../shared/reviewStatus'
import { moveTests, type ReviewMove } from './reviewActions'
import { onReviewClick } from './reviewClick'
import { clickAt, focusedParts, goApp, goGroup, goTest, goUp, useFollowCamera, useReviewFocus } from './reviewFocus'
import { useReviewModel, type ReviewGroup, type ReviewModel, type ReviewTest } from './reviewModel'
import { REVIEW_PANEL_W } from './reviewLayout'
import { statesOf } from './reviewStates'
import { SpecText, testSource } from './reviewText'

/** A click on the canvas moves the level (clickAt), and Esc goes one level up. */
function useCanvasClicks(model: ReviewModel | null) {
  useEffect(() => {
    if (!model) return
    const review = model
    const offClick = onReviewClick((at) => clickAt(review, at))
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      goUp(review)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      offClick()
      window.removeEventListener('keydown', onKey)
    }
  }, [model])
}

export function ReviewSidebar() {
  const model = useReviewModel()
  const focus = useReviewFocus((s) => s.focus)
  useFollowCamera(model)
  useCanvasClicks(model)
  if (!model) return null
  const { level, group, test } = focusedParts(model, focus)
  return (
    <aside
      aria-label="Review"
      className="absolute inset-y-0 right-0 z-40 flex max-w-full flex-col border-l border-[#E2DACE] bg-[#FAF8F5] text-[#1F1B16]"
      style={{ width: REVIEW_PANEL_W }}
    >
      <header className="border-b border-[#E2DACE] px-5 pt-4 pb-4">
        <nav aria-label="Breadcrumb">
          <ol className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-2 text-[13px] leading-5">
            <Crumb current={level === 'app'} onClick={() => goApp(model)}>
              {model.title}
            </Crumb>
            {group && (
              <>
                <Separator />
                <Crumb current={level === 'group'} onClick={() => goGroup(model, group.id)}>
                  {group.title}
                </Crumb>
              </>
            )}
            {test && (
              <>
                <Separator />
                <Crumb current>{test.title}</Crumb>
              </>
            )}
          </ol>
        </nav>
        <Progress accepted={model.accepted} total={model.tests.length} />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 pb-8">
        {test ? (
          <TestLevel key={test.testId} model={model} test={test} />
        ) : group ? (
          <GroupLevel key={group.id} model={model} group={group} />
        ) : (
          <AppLevel model={model} />
        )}
      </div>
    </aside>
  )
}

function Crumb({ current, onClick, children }: { current: boolean; onClick?: () => void; children: string }) {
  return (
    <li className="min-w-0">
      {current ? (
        <span aria-current="location" className="font-semibold">
          {children}
        </span>
      ) : (
        <button
          type="button"
          onClick={onClick}
          className="relative rounded-[4px] text-[#6B6259] underline-offset-2 before:absolute before:-inset-y-1 before:inset-x-0 hover:text-[#1F1B16] hover:underline focus-visible:outline-2 focus-visible:outline-[#1F1B16]"
        >
          {children}
        </button>
      )}
    </li>
  )
}

function Separator() {
  return (
    <li aria-hidden className="text-[#B9AFA3]">
      ›
    </li>
  )
}

function Progress({ accepted, total }: { accepted: number; total: number }) {
  return (
    <div className="mt-3">
      <p className="text-[13px] leading-5 text-[#6B6259]">
        <span className="font-semibold text-[#1F1B16] tabular-nums">{accepted}</span> of{' '}
        <span className="tabular-nums">{total}</span> tests accepted
      </p>
      <div
        role="progressbar"
        aria-label="Tests accepted"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={accepted}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#EAE4DA]"
      >
        <div
          className="h-full w-full rounded-full bg-[#1F1B16] transition-transform duration-[250ms] ease-out-quint"
          style={{ transform: `translateX(-${100 - (total ? (accepted / total) * 100 : 0)}%)` }}
        />
      </div>
    </div>
  )
}

/* ---- the levels ---------------------------------------------------------------------------- */

/* Three kinds of button: primary is the decision (Accept, Submit, Accept all), secondary the other
   decision (Flag), tertiary moves on or backs out (Previous, Next, Cancel) and stays quiet.
   Each takes the pointer 4px beyond its top and bottom edges (a hit area of 40px or more), and a
   decision gives a little under the press. */
const button =
  'relative inline-flex items-center justify-center rounded-[8px] font-medium before:absolute before:inset-x-0 before:-inset-y-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F1B16] disabled:cursor-default disabled:opacity-40'
const decision = 'transition-[scale,background-color] duration-[160ms] ease-out-quint enabled:active:scale-[0.96]'
const primary = cn(
  button,
  decision,
  'min-h-9 gap-2 bg-[#1F1B16] px-4 text-[14px] text-[#FAF8F5] enabled:hover:bg-[#3A332B]',
)
const secondary = cn(
  button,
  decision,
  'min-h-9 gap-2 border border-[#D8CFC2] bg-white px-4 text-[14px] text-[#1F1B16] enabled:hover:bg-[#F3EFE8]',
)
const tertiary = cn(
  button,
  'min-h-8 gap-1.5 px-3 text-[13px] text-[#6B6259] transition-[background-color,color] duration-[120ms] enabled:hover:bg-[#F3EFE8] enabled:hover:text-[#1F1B16]',
)
/** the arrows beside Previous and Next, at doop's own hairline stroke */
const ARROW = { size: 14 } as const

function AppLevel({ model }: { model: ReviewModel }) {
  return (
    <div>
      <h2 className="text-[20px] leading-7 font-semibold text-balance">{model.title}</h2>
      {model.description && (
        <p className="mt-1.5 text-[14px] leading-[21px] text-pretty text-[#3D362E]">{model.description}</p>
      )}
      <div className="mt-5 grid gap-2">
        {model.groups.map((g, i) => {
          /* the area's title above its first group */
          const heading = g.areaTitle && g.areaTitle !== model.groups[i - 1]?.areaTitle ? g.areaTitle : ''
          return (
            <div key={g.id}>
              {heading && (
                <h3 className="mt-3 mb-2 text-[12px] font-semibold tracking-[0.02em] text-[#6B6259] uppercase first:mt-0">
                  {heading}
                </h3>
              )}
              <button
                type="button"
                onClick={() => goGroup(model, g.id)}
                className="flex w-full items-center gap-3 rounded-[10px] border border-[#E2DACE] bg-white px-4 py-3 text-start hover:border-[#B9AFA3] focus-visible:outline-2 focus-visible:outline-[#1F1B16]"
              >
                <span className="min-w-0 flex-1 text-[14px] font-medium">{g.title}</span>
                <Count accepted={g.accepted} total={g.tests.length} />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Count({ accepted, total }: { accepted: number; total: number }) {
  const done = total > 0 && accepted === total
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium tabular-nums',
        done ? 'bg-[#E3F1E7] text-[#22603C]' : 'bg-[#F3EFE8] text-[#6B6259]',
      )}
      aria-label={`${accepted} of ${total} accepted`}
    >
      {accepted}/{total}
    </span>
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
        status === 'accepted' && 'bg-[#2E7D4F]',
        status === 'flagged' && 'bg-[#B83A2E]',
        status === 'to-review' && 'border-[1.5px] border-[#A89D90]',
      )}
    />
  )
}

function GroupLevel({ model, group }: { model: ReviewModel; group: ReviewGroup }) {
  const toReview = group.tests.filter((t) => t.status === 'to-review')
  const flagged = group.tests.filter((t) => t.status === 'flagged').length
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function acceptAll() {
    setBusy(true)
    setError(await moveTests(toReview, { to: 'accepted' }))
    setBusy(false)
  }
  return (
    <div>
      <h2 className="text-[20px] leading-7 font-semibold text-balance">{group.title}</h2>
      {group.description && (
        <p className="mt-1.5 text-[14px] leading-[21px] text-pretty text-[#3D362E]">{group.description}</p>
      )}
      <div className="mt-4">
        {toReview.length > 0 ? (
          <button type="button" className={primary} disabled={busy} onClick={acceptAll}>
            Accept all {toReview.length}
          </button>
        ) : (
          <p className="text-[13px] text-[#6B6259]">
            {flagged ? 'Nothing left to review.' : 'Every test here is accepted.'}
          </p>
        )}
        {toReview.length > 0 && flagged > 0 && (
          <p className="mt-2 text-[12px] text-[#6B6259]">Flagged tests stay flagged.</p>
        )}
        {error && <p className="mt-2 text-[13px] text-[#B83A2E]">{error}</p>}
      </div>
      <ul className="-mx-3.25 mt-5 grid gap-1.5">
        {group.tests.map((t) => (
          <li key={t.testId}>
            <button
              type="button"
              onClick={() => goTest(model, t.testId)}
              className="flex w-full items-center gap-3 rounded-[8px] border border-transparent px-3 py-2.5 text-start hover:border-[#E2DACE] hover:bg-white focus-visible:outline-2 focus-visible:outline-[#1F1B16]"
            >
              <StatusDot status={t.status} />
              <span className="min-w-0 flex-1 text-[14px]">{t.title}</span>
              <span className="text-[12px] text-[#6B6259]">{STATUS_LABEL[t.status]}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function TestLevel({ model, test }: { model: ReviewModel; test: ReviewTest }) {
  const index = model.tests.findIndex((t) => t.testId === test.testId)
  const previous = model.tests[index - 1]
  const next = model.tests[index + 1]
  const [flagging, setFlagging] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function move(to: ReviewMove) {
    setBusy(true)
    const failed = await moveTests([test], to)
    setBusy(false)
    setError(failed)
    if (failed) return
    setFlagging(false)
    if (next) goTest(model, next.testId)
  }

  const after = statesOf(test.html).at(-1)
  const source = testSource(test.testId)
  return (
    <div>
      <div className="flex items-start gap-3">
        <h2 className="min-w-0 flex-1 text-[20px] leading-7 font-semibold text-balance">{test.title}</h2>
        <StatusChip status={test.status} />
      </div>
      {after && (
        <figure className="mt-4">
          <figcaption className="mb-1.5 text-[12px] font-semibold text-[#6B6259]">Expected result</figcaption>
          <StateThumbnail html={after.html} width={after.width} height={after.height} label="Expected result" />
        </figure>
      )}
      {test.summary && <p className="mt-4 text-[14px] leading-[21px] text-pretty text-[#3D362E]">{test.summary}</p>}
      {test.status === 'flagged' && test.approval?.note && <Note label="Your flag" text={test.approval.note} />}
      {test.status === 'to-review' && test.approval?.reopened && test.approval.note && (
        <Note label="Flagged before this test changed" text={test.approval.note} />
      )}
      {test.stale && (
        <p className="mt-4 rounded-[8px] bg-[#FFF4D6] px-3 py-2 text-[13px] text-[#B45309]">
          These states were taken before the test’s text last changed.
        </p>
      )}

      {flagging ? (
        <form
          className="mt-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (note.trim()) void move({ to: 'flagged', note })
          }}
        >
          <label htmlFor="review-note" className="text-[13px] font-medium">
            What is wrong?
          </label>
          <textarea
            id="review-note"
            autoFocus
            value={note}
            maxLength={MAX_REVIEW_NOTE}
            onChange={(e) => setNote(e.target.value)}
            rows={4}
            className="mt-1.5 w-full resize-y rounded-[8px] border border-[#D8CFC2] bg-white px-3 py-2 text-[14px] leading-5 outline-none focus:border-[#1F1B16]"
          />
          <div className="mt-2 flex items-center gap-3">
            <button type="submit" className={primary} disabled={busy || !note.trim()}>
              Submit
            </button>
            <button type="button" className={tertiary} onClick={() => setFlagging(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-5 flex gap-3">
          <button
            type="button"
            className={cn(primary, 'flex-1')}
            disabled={busy || test.status === 'accepted'}
            onClick={() => void move({ to: 'accepted' })}
          >
            {test.status === 'accepted' ? 'Accepted' : 'Accept'}
          </button>
          <button
            type="button"
            className={cn(secondary, 'flex-1')}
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
      {error && <p className="mt-2 text-[13px] text-[#B83A2E]">{error}</p>}

      {/* the row sits out by the buttons' padding, so the arrows line up with the column's edges */}
      <div className="-mx-2.5 mt-4 flex items-center justify-between">
        <button
          type="button"
          className={cn(tertiary, 'ps-2.5')}
          disabled={!previous}
          onClick={() => previous && goTest(model, previous.testId)}
        >
          <ArrowLeftIcon {...ARROW} />
          Previous test
        </button>
        <button
          type="button"
          className={cn(tertiary, 'pe-2.5')}
          disabled={!next}
          onClick={() => next && goTest(model, next.testId)}
        >
          Next test
          <ArrowRightIcon {...ARROW} />
        </button>
      </div>

      <details className="group mt-6 border-t border-[#E2DACE] pt-4">
        <summary className="cursor-pointer text-[13px] font-medium text-[#6B6259] select-none hover:text-[#1F1B16]">
          <span className="group-open:hidden">Show steps</span>
          <span className="hidden group-open:inline">Hide steps</span>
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
            <p className="mt-3 text-[13px] text-[#6B6259]">
              The last step, between before and after: <span className="text-[#1F1B16]">{test.action}</span>
            </p>
          )}
          {source && (
            <p className="mt-3 font-mono text-[12px] text-[#6B6259]">
              {source.file} {source.heading}
            </p>
          )}
        </div>
      </details>
    </div>
  )
}

function StatusChip({ status }: { status: ReviewStatus }) {
  return (
    <span className="mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#E2DACE] bg-white px-2.5 py-0.5 text-[12px] font-medium">
      <StatusDot status={status} />
      {STATUS_LABEL[status]}
    </span>
  )
}

function Note({ label, text }: { label: string; text: string }) {
  return (
    <div className="mt-4 rounded-[8px] border border-[#EBC9C4] bg-[#FBF1EF] px-3 py-2">
      <p className="text-[12px] font-semibold text-[#8E2F25]">{label}</p>
      <p className="mt-0.5 text-[14px] leading-5 text-pretty whitespace-pre-wrap">{text}</p>
    </div>
  )
}

/** A state at the column's width: its own HTML in a sandboxed frame, scaled down, inert. */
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
  const box = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(REVIEW_PANEL_W - 40)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => entry && setShown(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const scale = shown / width
  return (
    <div
      ref={box}
      className="overflow-hidden rounded-[8px] bg-white outline-1 -outline-offset-1 outline-black/10"
      style={{ height: Math.round(height * scale) }}
    >
      <iframe
        sandbox=""
        title={label}
        srcDoc={html}
        tabIndex={-1}
        className="pointer-events-none block origin-top-left border-0"
        style={{ width, height, transform: `scale(${scale})` }}
      />
    </div>
  )
}
