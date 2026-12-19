/* plainsight review mode's one sidebar, down the right edge: the breadcrumb and the progress on
   top, then what the level in focus needs (the app, a group, a test). Clicking in it moves the
   canvas; moving the canvas moves it (reviewFocus.ts). */
import { useEffect } from 'react'
import { cn } from '@/lib/utils'
import { onReviewClick } from './reviewClick'
import { focusedParts, goApp, goGroup, goTest, useFollowCamera, useReviewFocus } from './reviewFocus'
import { useReviewModel, type Box, type ReviewModel } from './reviewModel'
import { REVIEW_PANEL_W } from './reviewLayout'

const inside = (b: Box, p: { x: number; y: number }) =>
  p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height

/** A click on the canvas goes to what it landed on: a test, else the group around it. */
function useCanvasClicks(model: ReviewModel | null) {
  useEffect(() => {
    if (!model) return
    return onReviewClick((at) => {
      const test = model.tests.find((t) => inside(t.box, at))
      if (test) return goTest(model, test.testId)
      const group = model.groups.find((g) => inside(g.box, at))
      if (group) goGroup(model, group.id)
    })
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
      className="absolute inset-y-0 right-0 z-40 flex flex-col border-l border-[#E2DACE] bg-[#FAF8F5] text-[#1F1B16]"
      style={{ width: REVIEW_PANEL_W }}
    >
      <header className="border-b border-[#E2DACE] px-5 pt-4 pb-4">
        <nav aria-label="Breadcrumb">
          <ol className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] leading-5">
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
      <div className="min-h-0 flex-1 overflow-y-auto" />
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
          className="rounded-[4px] text-[#6B6259] underline-offset-2 hover:text-[#1F1B16] hover:underline focus-visible:outline-2 focus-visible:outline-[#1F1B16]"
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
          className={cn('h-full rounded-full bg-[#1F1B16] transition-[width] duration-500 ease-out')}
          style={{ width: `${total ? (accepted / total) * 100 : 0}%` }}
        />
      </div>
    </div>
  )
}
