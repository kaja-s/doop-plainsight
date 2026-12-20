/* plainsight review mode on the canvas: what each level shows, drawn around doop's flat frames.
   Only the test frames show; the app, area and group frames stay on the canvas for the design view
   but not here. Each group is a block drawn under its tests (ReviewBlocks, in world space); over
   everything, in screen pixels, its title and count, a badge per test, the selected test's border,
   and the areas a click goes to (ReviewMarks). The test frames fade by level (reviewLooks):

   - app: no test frames, a faint placeholder for each, and each block's title and count
   - group: that group's tests, small; the other groups dimmed
   - test: that test's live HTML, its neighbours dimmed */
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import { useEffect } from 'react'
import { cn } from '@/lib/utils'
import { focusedParts, useReviewFocus } from './reviewFocus'
import { useReviewModel, type Box, type ReviewModel, type ReviewTest } from './reviewModel'

/** how a frame shows in review mode: its opacity, and whether its HTML takes the pointer */
export interface ReviewLook {
  opacity: number
  live: boolean
}

export const useReviewLooks = create<{ looks: Record<string, ReviewLook> }>(() => ({ looks: {} }))

/** the fades between levels: the camera's 400 ms and its curve (Stage's easeInOutCubic) */
export const FADE = 'opacity 400ms var(--ease-in-out-cubic)'
/** the neighbours of the test in focus, in its group */
const NEIGHBOUR = 0.45
/** the other groups while one is in focus */
const OTHER_GROUP = 0.4

function looksFor(model: ReviewModel, focus: ReturnType<typeof focusedParts>) {
  const looks: Record<string, ReviewLook> = {}
  const hidden = { opacity: 0, live: false }
  for (const id of [model.frameIds.app, ...model.frameIds.areas]) if (id) looks[id] = hidden
  for (const g of model.groups) {
    if (g.frameId) looks[g.frameId] = hidden
    for (const t of g.tests) {
      const inGroup = focus.group?.id === g.id
      looks[t.frameId] =
        focus.level === 'app' || !inGroup
          ? hidden
          : focus.level === 'group'
            ? { opacity: 1, live: false }
            : t.testId === focus.test?.testId
              ? { opacity: 1, live: true }
              : { opacity: NEIGHBOUR, live: false }
    }
  }
  return looks
}

/** corners over a test card follow its own 12px (world) corners; a group's block keeps 14px on screen */
const CARD_RADIUS = 'calc(12px * var(--zoom, 1))'
const BLOCK_RADIUS = '14px'

/** An opacity that fades a screen-size mark out as what it sits on shrinks on screen: 0 below
 *  `from` screen px, 1 from `from + over`. A block too narrow for its title and count, or a card too
 *  short for its badge, shows neither, so they never pile onto their neighbours. */
function fitsOnScreen(worldSize: number, from: number, over: number) {
  return `clamp(0, calc((var(--zoom, 1) * ${worldSize} - ${from}) / ${over}), 1)`
}

/** world px for a box, in screen px over the stage (the label layer's --vx, --vy and --zoom) */
function screenBox(b: Box) {
  return {
    left: `calc(var(--vx, 0px) + ${b.x}px * var(--zoom, 1))`,
    top: `calc(var(--vy, 0px) + ${b.y}px * var(--zoom, 1))`,
    width: `calc(${b.width}px * var(--zoom, 1))`,
    height: `calc(${b.height}px * var(--zoom, 1))`,
  }
}

/** Under the frames, in world space: a block per group, and a faint placeholder for each test
 *  whose frame is not showing. Publishes the frames' looks. */
export function ReviewBlocks() {
  const model = useReviewModel()
  const focus = useReviewFocus((s) => s.focus)
  const parts = model ? focusedParts(model, focus) : null
  useEffect(() => {
    if (model && parts) useReviewLooks.setState({ looks: looksFor(model, parts) })
  }, [model, parts?.level, parts?.group?.id, parts?.test?.testId]) // oxlint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => useReviewLooks.setState({ looks: {} }), [])
  if (!model || !parts) return null
  return (
    <div className="pointer-events-none absolute top-0 left-0" data-review-blocks="">
      {model.groups.map((g) => {
        const current = parts.group?.id === g.id
        const selected = current && parts.level === 'group'
        return (
          <div
            key={g.id}
            className={cn(
              'absolute rounded-[calc(14px/var(--zoom,1))] border-solid',
              selected ? 'bg-[#F3EFE8]' : 'bg-[#F5F1EB]',
            )}
            style={{
              left: g.box.x,
              top: g.box.y,
              width: g.box.width,
              height: g.box.height,
              borderWidth: selected ? 'calc(2px / var(--zoom, 1))' : 'calc(1px / var(--zoom, 1))',
              borderColor: selected ? '#1F1B16' : '#E2DACE',
              opacity: parts.level !== 'app' && !current ? OTHER_GROUP : 1,
              transition: FADE,
            }}
          />
        )
      })}
      {model.groups.flatMap((g) =>
        g.tests.map((t) => {
          const showing = parts.level !== 'app' && parts.group?.id === g.id
          return (
            <div
              key={t.frameId}
              className="absolute rounded-[calc(10px/var(--zoom,1))] bg-[#E7E0D6]"
              style={{
                left: t.box.x,
                top: t.box.y,
                width: t.box.width,
                height: t.box.height,
                opacity: showing ? 0 : parts.level === 'app' ? 0.75 : 0.75 * OTHER_GROUP,
                transition: FADE,
              }}
            />
          )
        }),
      )}
    </div>
  )
}

/** Over everything, in screen px: each block's title and count, each test's status badge, the
 *  selected test's border, and the areas a click goes to, lit on hover. */
export function ReviewMarks({ layer }: { layer: HTMLElement }) {
  const model = useReviewModel()
  const focus = useReviewFocus((s) => s.focus)
  if (!model) return null
  const parts = focusedParts(model, focus)
  const clickable = (box: Box, key: string, label: string, radius: string) => (
    <div
      key={key}
      aria-label={label}
      data-review-target={key}
      className="pointer-events-auto absolute cursor-pointer transition-[background-color,box-shadow] duration-150 hover:bg-[#1F1B16]/[0.035] hover:shadow-[inset_0_0_0_1px_#B9AFA3]"
      style={{ ...screenBox(box), borderRadius: radius }}
    />
  )
  return createPortal(
    <div className="absolute inset-0" data-review-marks="">
      {/* what a click goes to: every group from the app, the other groups and the group's other
          tests from inside one */}
      {model.groups.map((g) =>
        parts.level === 'app' || parts.group?.id !== g.id
          ? clickable(g.box, `group:${g.id}`, g.title, BLOCK_RADIUS)
          : g.tests
              .filter((t) => t.testId !== parts.test?.testId)
              .map((t) => clickable(t.box, `test:${t.testId}`, t.title, CARD_RADIUS)),
      )}
      {model.groups.map((g) => (
        <div
          key={g.id}
          className="pointer-events-none absolute flex items-center gap-2 overflow-hidden"
          style={{
            ...screenBox(g.box),
            height: 'auto',
            transform: 'translate(14px, 11px)',
            maxWidth: `calc(${g.box.width}px * var(--zoom, 1) - 28px)`,
            opacity: `calc(${parts.level !== 'app' && parts.group?.id !== g.id ? OTHER_GROUP + 0.2 : 1} * ${fitsOnScreen(g.box.width, 120, 60)})`,
            transition: FADE,
          }}
        >
          <span className="truncate text-[14px] leading-5 font-semibold text-[#1F1B16]">{g.title}</span>
          <span
            className={cn(
              'shrink-0 rounded-full px-2 py-px text-[12px] leading-[18px] font-medium tabular-nums',
              g.tests.length && g.accepted === g.tests.length
                ? 'bg-[#E3F1E7] text-[#22603C]'
                : 'bg-white/80 text-[#6B6259]',
            )}
          >
            {g.accepted}/{g.tests.length}
          </span>
        </div>
      ))}
      {model.tests.map((t) => (
        <StatusBadge
          key={t.frameId}
          test={t}
          opacity={parts.level !== 'app' && parts.group?.id !== t.groupId ? OTHER_GROUP + 0.2 : 1}
        />
      ))}
      {parts.level === 'test' && parts.test && (
        <div
          className="pointer-events-none absolute border-2 border-[#1F1B16]"
          style={{ ...screenBox(parts.test.box), borderRadius: CARD_RADIUS }}
        />
      )}
    </div>,
    layer,
  )
}

/** A test card's status in its top-right corner: a check for Accepted, a flag for Flagged. */
function StatusBadge({ test, opacity }: { test: ReviewTest; opacity: number }) {
  if (test.status === 'to-review') return null
  const accepted = test.status === 'accepted'
  return (
    <div
      role="img"
      aria-label={accepted ? `${test.title}: accepted` : `${test.title}: flagged`}
      className={cn(
        'pointer-events-none absolute grid size-6 place-items-center rounded-full text-white shadow-[0_1px_2px_rgba(31,27,22,0.25)]',
        accepted ? 'bg-[#2E7D4F]' : 'bg-[#B83A2E]',
      )}
      style={{
        left: `calc(var(--vx, 0px) + ${test.box.x + test.box.width}px * var(--zoom, 1))`,
        top: `calc(var(--vy, 0px) + ${test.box.y}px * var(--zoom, 1))`,
        transform: 'translate(calc(-100% - 10px), 10px)',
        opacity: `calc(${opacity} * ${fitsOnScreen(test.box.height, 40, 24)})`,
        transition: FADE,
      }}
    >
      {accepted ? (
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
          <path
            d="M3 7.4l2.6 2.6L11 4.4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
          <path d="M4 12.5V2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M4.6 2.4h6.2l-1.6 2.6 1.6 2.6H4.6z" fill="currentColor" />
        </svg>
      )}
    </div>
  )
}
