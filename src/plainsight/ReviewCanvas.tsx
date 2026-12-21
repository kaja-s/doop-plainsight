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
import { focusedParts, goArea, useReviewFocus, useReviewReady } from './reviewFocus'
import { clusterColors } from './reviewClusters'
import { useReviewView, type Box, type ReviewModel, type ReviewTest } from './reviewModel'
import { centre, edgeToward, GROUP_PAD, groupHead, type MapArea, type MapPlan } from './reviewMap'
import { useCamera } from '../lib/camera'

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

function looksFor(model: ReviewModel, focus: ReturnType<typeof focusedParts>, map: boolean) {
  const looks: Record<string, ReviewLook> = {}
  const hidden = { opacity: 0 }
  for (const id of [model.frameIds.app, ...model.frameIds.areas]) if (id) looks[id] = hidden
  for (const g of model.groups) {
    if (g.frameId) looks[g.frameId] = hidden
    for (const t of g.tests) {
      const inGroup = focus.group?.id === g.id
      /* the map shows every test on its group from the start; the grid shows a group's when it opens */
      looks[t.frameId] =
        map && (focus.level === 'app' || !inGroup)
          ? { opacity: focus.level === 'app' ? 1 : OTHER_GROUP }
          : focus.level === 'app' || !inGroup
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
/* the blocks' corners, in screen px: 8px, or less once the block's own 48 world px are smaller */
const BLOCK_RADIUS = 'min(8px, calc(48px * var(--zoom, 1)))'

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

/** A group's title and count on the map, in world px: 40% of the band over its tests, from the
 *  group's left padding, cut short with an ellipsis before the count. */
function MapGroupTitle({ group, opacity }: { group: ReviewModel['groups'][number]; opacity: number }) {
  const head = groupHead(group.box.width - 2 * GROUP_PAD)
  const done = group.tests.length > 0 && group.accepted === group.tests.length
  return (
    <div
      className="absolute flex items-center gap-[0.5em]"
      style={{
        left: `calc(${GROUP_PAD}px * var(--zoom, 1))`,
        right: `calc(${GROUP_PAD}px * var(--zoom, 1))`,
        top: 0,
        height: `calc(${head}px * var(--zoom, 1))`,
        fontSize: `calc(${head * 0.4}px * var(--zoom, 1))`,
        opacity,
        transition: FADE,
      }}
    >
      <span className="min-w-0 truncate leading-[1.2] font-semibold text-ps-text">{group.title}</span>
      <span
        className={cn(
          'ms-auto shrink-0 rounded-[0.25em] px-[0.45em] py-[0.05em] text-[0.7em] leading-[1.3] font-medium tabular-nums',
          done ? 'bg-ps-accepted-soft text-ps-accepted-ink' : 'bg-ps-surface/80 text-ps-secondary',
        )}
      >
        {group.accepted}/{group.tests.length}
      </span>
    </div>
  )
}

/** Under the frames, in world space: a block per group. Publishes the frames' looks. */
export function ReviewBlocks() {
  /* nothing until the review has settled on entry (enterReview) */
  const view = useReviewView()
  const model = view?.model ?? null
  const plan = view?.plan ?? null
  const ready = useReviewReady()
  const focus = useReviewFocus((s) => s.focus)
  const parts = model ? focusedParts(model, focus) : null
  useEffect(() => {
    if (model && parts && ready) useReviewLooks.setState({ looks: looksFor(model, parts, !!plan) })
  }, [model, plan, ready, parts?.level, parts?.group?.id, parts?.test?.testId]) // oxlint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => useReviewLooks.setState({ looks: {} }), [])
  if (!model || !parts || !ready) return null
  return (
    <div className="pointer-events-none absolute top-0 left-0" data-review-blocks="">
      {plan && (
        <MapBackdrop
          model={model}
          plan={plan}
          openArea={parts.level === 'app' ? null : (parts.group?.areaTitle ?? null)}
        />
      )}
      {model.groups.map((g) => {
        const current = parts.group?.id === g.id
        const selected = current && parts.level === 'group'
        const tint = clusterColors(g.cluster)
        return (
          <div
            key={g.id}
            className="absolute rounded-[min(48px,calc(8px/var(--zoom,1)))] border-solid"
            style={{
              /* on the map a group is a near-white box on its area's tinted panel */
              backgroundColor: selected ? tint.selected : plan ? 'rgba(255, 255, 255, 0.72)' : tint.fill,
              left: g.box.x,
              top: g.box.y,
              width: g.box.width,
              height: g.box.height,
              borderWidth: 'calc(1px / var(--zoom, 1))',
              borderColor: selected ? 'var(--color-ps-text)' : tint.edge,
              opacity: parts.level !== 'app' && !current ? OTHER_GROUP : 1,
              boxShadow: plan ? undefined : LIFT,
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
  const view = useReviewView()
  const model = view?.model ?? null
  const plan = view?.plan ?? null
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
              {/* on the map the tests show under the title from the overview on, so the title is drawn
                  in world px in the band over them (groupHead): it shrinks with the tests, never hides
                  and never runs onto them */}
              {plan && <MapGroupTitle group={g} opacity={label} />}
              <div
                className={cn('flex items-start gap-2 @max-[200px]:hidden', plan && 'hidden')}
                style={{ opacity: label, transition: FADE }}
              >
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
                className={cn(
                  'hidden max-w-full shrink-0 self-start truncate rounded-[4px] border border-ps-border bg-ps-surface px-2 py-1 text-[14px] leading-5 font-semibold text-ps-text shadow-[0_1px_2px_rgba(0,0,0,0.08)] @max-[110px]:invisible',
                  /* on the map the tests show under it and the area tags name the overview: no tab */
                  !plan && '@max-[200px]:block',
                )}
                style={{ opacity: label, transition: FADE }}
              >
                {g.title}
              </p>
              {/* on the map the tests sit on the block themselves, so it needs no placeholders */}
              {!plan && (
                <div
                  className="flex min-h-0 flex-1 flex-col gap-1.5 @max-[200px]:gap-1"
                  style={{
                    opacity: open ? 0 : dimmed ? OTHER_GROUP : 1,
                    transition: FADE,
                  }}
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
              )}
            </div>
          </div>
        )
      })}
      <AreaTags model={model} areas={view?.areas ?? []} />
      {model.tests.map((t) => (
        <StatusBadge
          key={t.frameId}
          test={t}
          open={!!plan || (parts.level !== 'app' && parts.group?.id === t.groupId)}
        />
      ))}
      {parts.level === 'test' && parts.test && (
        <div
          className="pointer-events-none absolute border border-ps-text"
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

/** a gentle S from a to b, both handles along the longer axis */
function curve(a: { x: number; y: number }, b: { x: number; y: number }, bend = 0.35) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  return Math.abs(dx) > Math.abs(dy)
    ? `M${a.x},${a.y} C${a.x + dx * bend},${a.y} ${b.x - dx * bend},${b.y} ${b.x},${b.y}`
    : `M${a.x},${a.y} C${a.x},${a.y + dy * bend} ${b.x},${b.y - dy * bend} ${b.x},${b.y}`
}

/** The map under the groups, in world space: a thin line from the app's card to each area, each
 *  area's tinted panel, and the app's card in the middle (its name and description, sized with the
 *  card so they read wherever the panels do). An open group's area stays; the others dim. */
function MapBackdrop({ model, plan, openArea }: { model: ReviewModel; plan: MapPlan; openArea: string | null }) {
  const hub = centre(plan.hub)
  const all = [plan.hub, ...plan.areas.map((a) => a.box)]
  const x0 = Math.min(...all.map((b) => b.x))
  const y0 = Math.min(...all.map((b) => b.y))
  const x1 = Math.max(...all.map((b) => b.x + b.width))
  const y1 = Math.max(...all.map((b) => b.y + b.height))
  const dim = (title: string) => (openArea !== null && openArea !== title ? OTHER_GROUP : 1)
  return (
    <>
      <svg
        aria-hidden
        className="absolute overflow-visible"
        style={{ left: x0, top: y0, width: x1 - x0, height: y1 - y0 }}
        viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`}
      >
        {plan.areas.map((a) => {
          const from = edgeToward(plan.hub, centre(a.box))
          const to = edgeToward(a.box, hub)
          return (
            <path
              key={a.title + a.box.x}
              d={curve(from, to)}
              fill="none"
              stroke={clusterColors(a.cluster).ink}
              strokeOpacity={0.9}
              strokeWidth={1.25}
              vectorEffect="non-scaling-stroke"
              style={{ opacity: dim(a.title), transition: FADE }}
            />
          )
        })}
      </svg>
      {plan.areas.map((a) => {
        const tint = clusterColors(a.cluster)
        return (
          <div
            key={a.title + a.box.x}
            className="absolute rounded-[min(96px,calc(12px/var(--zoom,1)))] border-solid"
            style={{
              left: a.box.x,
              top: a.box.y,
              width: a.box.width,
              height: a.box.height,
              backgroundColor: tint.fill,
              borderWidth: 'calc(1px / var(--zoom, 1))',
              borderColor: tint.edge,
              boxShadow: LIFT,
              opacity: dim(a.title),
              transition: FADE,
            }}
          />
        )
      })}
      <div
        className="absolute flex flex-col justify-center rounded-[min(96px,calc(12px/var(--zoom,1)))] border-solid border-ps-border bg-ps-surface [container-type:inline-size]"
        style={{
          left: plan.hub.x,
          top: plan.hub.y,
          width: plan.hub.width,
          height: plan.hub.height,
          padding: '0 6cqw',
          borderWidth: 'calc(1px / var(--zoom, 1))',
          boxShadow: LIFT,
          opacity: openArea === null ? 1 : OTHER_GROUP,
          transition: FADE,
        }}
      >
        <p className="text-[3.2cqw] leading-[1.3] font-semibold text-ps-secondary">Project</p>
        <p className="mt-[1cqw] line-clamp-2 text-[7cqw] leading-[1.15] font-semibold text-balance text-ps-text">
          {model.title}
        </p>
        {model.description && (
          <p className="mt-[2cqw] line-clamp-3 text-[3.6cqw] leading-[1.45] text-pretty text-ps-secondary">
            {model.description}
          </p>
        )}
      </div>
    </>
  )
}

/* an area tag's height and the room kept round it, screen px */
const TAG_H = 24
const TAG_GAP = 4
/** the narrowest tag kept: its swatch, a few letters and its count */
const TAG_MIN = 72

/** Each area's name on a tag in screen px, above its panel's top-left corner, so every area reads from
 *  the overview. A tag reaches at most to the next tag along its row: past that its name is cut short
 *  (the whole name is its tooltip and its accessible name). Only a tag left under TAG_MIN px goes. */
function AreaTags({ model, areas }: { model: ReviewModel; areas: readonly MapArea[] }) {
  const zoom = useCamera((s) => s.viewport.zoom)
  const focus = useReviewFocus((s) => s.focus)
  if (focusedParts(model, focus).level !== 'app') return null
  /* widths are guessed from the text (13px semibold, ~7.4px a character) so no tag is measured */
  const tags = areas.map((a) => ({
    area: a,
    x: a.box.x * zoom,
    y: a.box.y * zoom - TAG_H - TAG_GAP,
    w: 28 + a.title.length * 7.4 + 34,
  }))
  /* the room before the next tag to the right on the same band, or the tag's own width */
  const sized = tags.map((t) => {
    const next = tags
      .filter((o) => o !== t && o.x > t.x && Math.abs(o.y - t.y) < TAG_H + TAG_GAP)
      .reduce((m, o) => Math.min(m, o.x), Infinity)
    return { ...t, room: Math.min(t.w, next - t.x - TAG_GAP * 2) }
  })
  return (
    <>
      {sized
        .filter((t) => t.room >= TAG_MIN)
        .map(({ area: a, room }) => {
          const tint = clusterColors(a.cluster)
          return (
            <button
              type="button"
              key={a.title + a.box.x}
              aria-label={`${a.title}: ${a.accepted} of ${a.tests} accepted`}
              title={a.title}
              /* the stage takes a press for a pan or a click on the canvas: the tag keeps its own */
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => goArea(a.box)}
              className="pointer-events-auto absolute flex h-6 max-w-72 cursor-pointer items-center gap-1.5 rounded-[5px] border border-solid bg-ps-surface px-2 text-[13px] leading-5 font-semibold whitespace-nowrap text-ps-text shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-[background-color,scale] duration-[120ms] before:absolute before:inset-x-0 before:-inset-y-2 hover:bg-ps-soft active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-ps-focus"
              style={{
                left: `calc(var(--vx, 0px) + ${a.box.x}px * var(--zoom, 1))`,
                top: `calc(var(--vy, 0px) + ${a.box.y}px * var(--zoom, 1) - ${TAG_H + TAG_GAP}px)`,
                borderColor: tint.edge,
                maxWidth: room,
              }}
            >
              <span aria-hidden className="size-2 shrink-0 rounded-[2px]" style={{ backgroundColor: tint.ink }} />
              <span className="min-w-0 truncate">{a.title}</span>
              <span className="shrink-0 font-medium text-ps-secondary tabular-nums">
                {a.accepted}/{a.tests}
              </span>
            </button>
          )
        })}
    </>
  )
}
