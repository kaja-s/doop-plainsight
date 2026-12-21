/* plainsight review mode on the canvas: what each level shows, drawn around doop's flat frames.
   Only the test frames show; the app, area and group frames stay on the canvas for the design view
   but not here. Each group is a block drawn under its tests (ReviewBlocks, in world space); over
   everything, in screen pixels, each block's card (its title and count, and a placeholder per test
   with its badge, filling the block), a badge per open test, the selected test's border, and the
   areas a click goes to (ReviewMarks). The test frames fade by level (reviewLooks):

   - app: no test frames; each block's card, readable at any zoom
   - group: that group's tests, small; the other groups dimmed
   - test: that test's HTML, its neighbours dimmed */
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import { useEffect, type CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import { focusedParts, useReviewFocus, useReviewReady } from './reviewFocus'
import { clusterColors } from './reviewClusters'
import { useReviewModel, type Box, type ReviewModel, type ReviewTest } from './reviewModel'

/** how a frame shows in review mode. No frame takes the pointer or the keyboard (FrameView makes
 *  each inert), so a wheel, a pinch or a drag over the test in focus moves the camera as anywhere. */
export interface ReviewLook {
  opacity: number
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
  const hidden = { opacity: 0 }
  for (const id of [model.frameIds.app, ...model.frameIds.areas]) if (id) looks[id] = hidden
  for (const g of model.groups) {
    if (g.frameId) looks[g.frameId] = hidden
    for (const t of g.tests) {
      const inGroup = focus.group?.id === g.id
      looks[t.frameId] =
        focus.level === 'app' || !inGroup
          ? hidden
          : focus.level === 'group'
            ? { opacity: 1 }
            : { opacity: t.testId === focus.test?.testId ? 1 : NEIGHBOUR }
    }
  }
  return looks
}

/* a badge in a placeholder: in its top-right corner; in a placeholder too short for that, smaller
   and centred down its right edge; in one too short for even that, none */
const SLOT_BADGE =
  'absolute end-1.5 top-1.5 [@container(max-height:35px)]:top-1/2 [@container(max-height:35px)]:-translate-y-1/2 [@container(max-height:35px)]:scale-[0.67] [@container(max-height:17px)]:hidden'

/** a soft shadow under the blocks and the test cards, the same on screen at any zoom: they are drawn
 *  in the world, which scales with the camera, so its lengths are divided by --zoom */
const onScreen = (n: number) => `calc(${n}px / var(--zoom, 1))`
export const LIFT = `0 ${onScreen(1)} ${onScreen(2)} rgba(0, 0, 0, 0.08), 0 ${onScreen(4)} ${onScreen(12)} rgba(0, 0, 0, 0.1), 0 ${onScreen(12)} ${onScreen(32)} rgba(0, 0, 0, 0.1)`

/** corners over a test card follow its own 12px (world) corners; a group's block keeps 8px on screen */
const CARD_RADIUS = 'calc(12px * var(--zoom, 1))'
const BLOCK_RADIUS = '8px'

/** An opacity that fades a screen-size mark out as what it sits on shrinks on screen: 0 below
 *  `from` screen px, 1 from `from + over`. A test card too short for its badge shows none, so
 *  badges never pile onto their neighbours. */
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

/** Under the frames, in world space: a block per group. Publishes the frames' looks. */
export function ReviewBlocks() {
  /* nothing until the review has settled on entry (enterReview) */
  const model = useReviewModel()
  const ready = useReviewReady()
  const focus = useReviewFocus((s) => s.focus)
  const parts = model ? focusedParts(model, focus) : null
  useEffect(() => {
    if (model && parts && ready) useReviewLooks.setState({ looks: looksFor(model, parts) })
  }, [model, ready, parts?.level, parts?.group?.id, parts?.test?.testId]) // oxlint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => useReviewLooks.setState({ looks: {} }), [])
  if (!model || !parts || !ready) return null
  return (
    <div className="pointer-events-none absolute top-0 left-0" data-review-blocks="">
      {model.groups.map((g) => {
        const current = parts.group?.id === g.id
        const selected = current && parts.level === 'group'
        const tint = clusterColors(g.cluster)
        return (
          <div
            key={g.id}
            className="absolute rounded-[calc(8px/var(--zoom,1))] border-solid"
            style={{
              backgroundColor: selected ? tint.selected : tint.fill,
              left: g.box.x,
              top: g.box.y,
              width: g.box.width,
              height: g.box.height,
              borderWidth: selected ? 'calc(2px / var(--zoom, 1))' : 'calc(1px / var(--zoom, 1))',
              borderColor: selected ? 'var(--color-ps-text)' : tint.edge,
              opacity: parts.level !== 'app' && !current ? OTHER_GROUP : 1,
              boxShadow: LIFT,
              transition: FADE,
            }}
          />
        )
      })}
    </div>
  )
}

/** Over everything, in screen px: each block's title and count, each test's status badge, the
 *  selected test's border, and the areas a click goes to, lit on hover. */
export function ReviewMarks({ layer }: { layer: HTMLElement }) {
  const model = useReviewModel()
  const focus = useReviewFocus((s) => s.focus)
  const ready = useReviewReady()
  if (!model || !ready) return null
  const parts = focusedParts(model, focus)
  const clickable = (box: Box, key: string, label: string, radius: string) => (
    <div
      key={key}
      aria-label={label}
      data-review-target={key}
      className="pointer-events-auto absolute cursor-pointer transition-[background-color,box-shadow] duration-150 hover:bg-black/[0.03] hover:shadow-[inset_0_0_0_1px_var(--color-ps-border-strong)]"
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
      {model.groups.map((g) => {
        const open = parts.level !== 'app' && parts.group?.id === g.id
        const dimmed = parts.level !== 'app' && !open
        const label = dimmed ? OTHER_GROUP + 0.2 : 1
        /* the block's own card, laid out in screen px so it reads the same at any zoom: its title
           and count, then (until its tests show) a placeholder per test filling the width, with
           the test's badge in its corner. Zoomed out (a card under 200px wide) the title keeps its
           size on a tab, cut short with an ellipsis, and the placeholders take what is left. */
        return (
          <div
            key={g.id}
            className="pointer-events-none absolute overflow-hidden @container"
            style={{ ...screenBox(g.box), borderRadius: BLOCK_RADIUS }}
          >
            <div className="flex size-full flex-col gap-2.5 p-2.5 @max-[200px]:gap-1.5 @max-[200px]:p-1.5">
              <div className="flex items-start gap-2 @max-[200px]:hidden" style={{ opacity: label, transition: FADE }}>
                <span className="line-clamp-2 min-w-0 text-[14px] leading-5 font-semibold text-balance text-ps-text">
                  {g.title}
                </span>
                <span
                  className={cn(
                    'ms-auto shrink-0 rounded-[4px] px-2 py-px text-[12px] leading-[18px] font-medium tabular-nums',
                    g.tests.length && g.accepted === g.tests.length
                      ? 'bg-ps-accepted-soft text-ps-accepted-ink'
                      : 'bg-ps-surface/80 text-ps-secondary',
                  )}
                >
                  {g.accepted}/{g.tests.length}
                </span>
              </div>
              <p
                aria-hidden
                className="hidden max-w-full shrink-0 self-start truncate rounded-[4px] border border-ps-border bg-ps-surface px-2 py-1 text-[14px] leading-5 font-semibold text-ps-text shadow-[0_1px_2px_rgba(0,0,0,0.08)] @max-[200px]:block"
                style={{ opacity: label, transition: FADE }}
              >
                {g.title}
              </p>
              <div
                className="flex min-h-0 flex-1 flex-col gap-1.5 @max-[200px]:gap-1"
                style={{ opacity: open ? 0 : dimmed ? OTHER_GROUP : 1, transition: FADE }}
              >
                {g.tests.map((t) => (
                  <div
                    key={t.frameId}
                    className="relative min-h-0 flex-1 rounded-[2px] bg-white/65 [container-type:size]"
                  >
                    <Badge test={t} hidden={open} className={SLOT_BADGE} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )
      })}
      {model.tests.map((t) => (
        <StatusBadge key={t.frameId} test={t} open={parts.level !== 'app' && parts.group?.id === t.groupId} />
      ))}
      {parts.level === 'test' && parts.test && (
        <div
          className="pointer-events-none absolute border-2 border-ps-text"
          style={{ ...screenBox(parts.test.box), borderRadius: CARD_RADIUS }}
        />
      )}
    </div>,
    layer,
  )
}

/** A test's status: a green check for Accepted, a red flag for Flagged, nothing to review. */
function Badge({
  test,
  hidden,
  className,
  style,
}: {
  test: ReviewTest
  /** the copy that is faded out: kept from assistive tech, which reads the one that shows */
  hidden: boolean
  className?: string
  style?: CSSProperties
}) {
  if (test.status === 'to-review') return null
  const accepted = test.status === 'accepted'
  return (
    <div
      role="img"
      aria-label={accepted ? `${test.title}: accepted` : `${test.title}: flagged`}
      aria-hidden={hidden || undefined}
      className={cn(
        'pointer-events-none grid size-6 place-items-center rounded-full text-white shadow-[0_1px_2px_rgba(0,0,0,0.25)]',
        accepted ? 'bg-ps-accepted' : 'bg-ps-flagged',
        className,
      )}
      style={style}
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

/** The badge in a test card's top-right corner, once its group is open; until then the badge sits
 *  in the test's placeholder on its block, and the two cross-fade with the camera. */
function StatusBadge({ test, open }: { test: ReviewTest; open: boolean }) {
  return (
    <Badge
      test={test}
      hidden={!open}
      className="absolute"
      style={{
        left: `calc(var(--vx, 0px) + ${test.box.x + test.box.width}px * var(--zoom, 1))`,
        top: `calc(var(--vy, 0px) + ${test.box.y}px * var(--zoom, 1))`,
        transform: 'translate(calc(-100% - 10px), 10px)',
        opacity: open ? fitsOnScreen(test.box.height, 40, 24) : 0,
        transition: FADE,
      }}
    />
  )
}
