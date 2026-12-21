/* plainsight review mode: which level the review is at (the app, one group, one test) and the
   camera that goes with it. The sidebar and the breadcrumb move the camera (goApp, goGroup,
   goTest); zooming or panning by hand moves the level (useFollowCamera), so the sidebar always
   describes what the canvas shows. */
import { useEffect } from 'react'
import { create } from 'zustand'
import { useCamera, type Viewport } from '../lib/camera'
import { stageViewportSize } from '../lib/framePlacement'
import { frameHtmlReady } from '../lib/pages'
import { MAX_ZOOM } from '../lib/layoutZoom'
import { useStore } from '../lib/store'
import { fitBox } from '../lib/viewFit'
import { reviewView, type Box, type ReviewModel } from './reviewModel'
import { useReviewLayout } from './reviewMap'
import { REVIEW_FIT_MAX_ZOOM, REVIEW_MIN_ZOOM, reviewInsets } from './reviewLayout'

export type ReviewFocus = { level: 'app' } | { level: 'group'; groupId: string } | { level: 'test'; testId: string }

/** `moves` counts the level changes, so work that outlives a level (a save) can tell whether the
 *  reviewer moved meanwhile, even away and back; `ready` is the canvas whose review has settled on
 *  entry (enterReview), and until it is, nothing of the review draws */
export const useReviewFocus = create<{ focus: ReviewFocus; moves: number; ready: string | null }>(() => ({
  focus: { level: 'app' },
  moves: 0,
  ready: null,
}))

/** the review of the open canvas has settled on entry: the sidebar, the name tab and the blocks draw */
export function useReviewReady() {
  const ready = useReviewFocus((s) => s.ready)
  return useStore((s) => !!ready && s.canvas?.id === ready)
}

/** every level change glides there (Stage's fly-to, ease-in-out), fitted with padding */
export const FLY_MS = 400
/* while it glides, and a little after: the level it lands on is the one asked for, not one read
   from the frames it passes on the way */
let flyingUntil = 0

const reduceMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function flyTo(box: Box) {
  // reduced motion: the camera jumps (a 1 ms glide, since 0 reads as "default"); the opacity fades stay
  const duration = reduceMotion() ? 1 : FLY_MS
  flyingUntil = performance.now() + duration + 150
  useStore.getState().requestFlyToBox(box, duration)
}

/* the − and + buttons: doop's own step (1.25), around the middle of the canvas that shows (beside
   the sidebar, under the bar), easing out in 180 ms; at once under reduced motion. A click while a
   step runs steps on from where that one lands, and a hand pan or zoom takes over from it. The
   level follows the camera, as after a hand zoom. */
const ZOOM_STEP = 1.25
const ZOOM_MS = 180
let zooming: { raf: number; zoom: number } | null = null

export function zoomBy(direction: 1 | -1) {
  // a level's glide lands first
  if (performance.now() < flyingUntil) return
  const from = useCamera.getState().viewport
  const zoom = Math.min(MAX_ZOOM, Math.max(REVIEW_MIN_ZOOM, (zooming?.zoom ?? from.zoom) * ZOOM_STEP ** direction))
  if (zooming) cancelAnimationFrame(zooming.raf)
  zooming = null
  const stage = stageViewportSize()
  const cx = reviewInsets().left + (stage.width - reviewInsets().left - reviewInsets().right) / 2
  const cy = reviewInsets().top + (stage.height - reviewInsets().top - reviewInsets().bottom) / 2
  // the world point under the middle stays there at every zoom on the way
  const at = (z: number): Viewport => ({
    x: cx - (cx - from.x) * (z / from.zoom),
    y: cy - (cy - from.y) * (z / from.zoom),
    zoom: z,
  })
  if (zoom === from.zoom) return
  if (reduceMotion()) return useStore.getState().setViewport(at(zoom))
  const start = performance.now()
  let wrote = from
  const step = (now: number) => {
    // someone else moved the camera since the last frame: theirs wins
    if (useCamera.getState().viewport !== wrote) return void (zooming = null)
    const t = Math.min(1, Math.max(0, (now - start) / ZOOM_MS))
    wrote = at(from.zoom * (zoom / from.zoom) ** (1 - (1 - t) ** 4))
    useStore.getState().setViewport(wrote)
    zooming = t < 1 ? { raf: requestAnimationFrame(step), zoom } : null
  }
  zooming = { raf: requestAnimationFrame(step), zoom }
}

/** whether the camera is at doop's zoom limit in that direction (the button turns off) */
export function atZoomLimit(zoom: number, direction: 1 | -1) {
  return direction === 1 ? zoom >= MAX_ZOOM : zoom <= REVIEW_MIN_ZOOM
}

function setFocus(focus: ReviewFocus) {
  const current = useReviewFocus.getState().focus
  if (JSON.stringify(current) !== JSON.stringify(focus)) useReviewFocus.setState((s) => ({ focus, moves: s.moves + 1 }))
}

export function goApp(model: ReviewModel) {
  setFocus({ level: 'app' })
  flyTo(model.box)
}

export function goGroup(model: ReviewModel, groupId: string) {
  const group = model.groups.find((g) => g.id === groupId)
  if (!group) return
  setFocus({ level: 'group', groupId })
  flyTo(group.box)
}

export function goTest(model: ReviewModel, testId: string) {
  const test = model.tests.find((t) => t.testId === testId)
  if (!test) return
  setFocus({ level: 'test', testId })
  flyTo(test.box)
}

/** One level up, refitted: a test to its group, a group to the app. */
export function goUp(model: ReviewModel) {
  const { level, group } = focusedParts(model, useReviewFocus.getState().focus)
  if (level === 'test' && group) goGroup(model, group.id)
  else goApp(model)
}

export const inside = (b: Box, p: { x: number; y: number }) =>
  p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height

/** A click on the canvas at a world point. Into a group from the app; into a test row of the
 *  group in focus; into another group from anywhere; and one level up on empty canvas or outside
 *  the test in focus. */
export function goArea(box: Box) {
  setFocus({ level: 'app' })
  flyTo(box)
}

export function clickAt(
  model: ReviewModel,
  at: { x: number; y: number },
  areas: readonly { title: string; box: Box }[] = [],
) {
  const { level, group, test } = focusedParts(model, useReviewFocus.getState().focus)
  /* the map, from the overview: the first click on an area goes to the area */
  const hitArea = level === 'app' ? areas.find((a) => inside(a.box, at)) : undefined
  /* already there (the camera at least 80% of the way to the area's fit): on to the group clicked */
  if (hitArea && useCamera.getState().viewport.zoom < 0.8 * reviewFit(hitArea.box).zoom) return goArea(hitArea.box)
  const hitGroup = model.groups.find((g) => inside(g.box, at))
  if (!hitGroup) return goUp(model)
  if (level === 'app' || hitGroup.id !== group?.id) return goGroup(model, hitGroup.id)
  const hitTest = hitGroup.tests.find((t) => inside(t.box, at))
  if (hitTest && hitTest.testId !== test?.testId) return goTest(model, hitTest.testId)
  if (!hitTest && level === 'test') goUp(model)
}

/** the camera that fits a box into the part of the stage the sidebar leaves: where a glide to it
 *  lands (Stage fits a box with the same insets and cap) */
const FIT_LIMITS = { min: REVIEW_MIN_ZOOM, max: REVIEW_FIT_MAX_ZOOM }

function reviewFit(box: Box): Viewport {
  return fitBox(box, stageViewportSize(), reviewInsets(), FIT_LIMITS)
}

/* how close to a box's own fit the camera must be to be at its level: a test at nearly its fit
   (the camera a click on it lands on), a group at well under its own, so a group of one test
   still reads as the group when it is fitted */
const TEST_AT = 0.9
const GROUP_AT = 0.6
const PAST_GROUP = 1.15

/* a camera at a box's fit: the zoom within 2% of it and the middle of the stage within 8 screen px
   of the box's (a saved camera is exact; a nudge by hand is not, and falls to the rule above) */
const SAME_ZOOM = 0.02
const SAME_MIDDLE = 8

/** how far a camera is from another, in screen px at the middle of the open stage and in zoom */
function cameraGap(a: Viewport, b: Viewport, stage: { width: number; height: number }) {
  const mx = reviewInsets().left + (stage.width - reviewInsets().right - reviewInsets().left) / 2
  const my = reviewInsets().top + (stage.height - reviewInsets().bottom - reviewInsets().top) / 2
  const world = (v: Viewport) => ({ x: (mx - v.x) / v.zoom, y: (my - v.y) / v.zoom })
  const wa = world(a)
  const wb = world(b)
  return { middle: Math.hypot(wa.x - wb.x, wa.y - wb.y) * a.zoom, zoom: Math.abs(Math.log(a.zoom / b.zoom)) }
}

/** The camera is where a glide to the test lands, and nearer that than its group's fit: a reload on a
 *  test in a group of one reads as the test, though the zoom cannot pass its group's. */
export function atTestFit(vp: Viewport, test: Box, group: Box, stage: { width: number; height: number }) {
  const toTest = cameraGap(vp, fitBox(test, stage, reviewInsets(), FIT_LIMITS), stage)
  if (toTest.zoom > SAME_ZOOM || toTest.middle > SAME_MIDDLE) return false
  const toGroup = cameraGap(vp, fitBox(group, stage, reviewInsets(), FIT_LIMITS), stage)
  return toTest.middle + toTest.zoom * 100 < toGroup.middle + toGroup.zoom * 100
}

const distance = (b: Box, p: { x: number; y: number }) =>
  Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.width), Math.max(b.y - p.y, 0, p.y - b.y - b.height))

/** The level the camera shows: the test or group nearest the middle of the open stage, when the
 *  zoom is close to its fit; else the app. */
export function focusForCamera(model: ReviewModel): ReviewFocus {
  return levelAt(model, useCamera.getState().viewport, stageViewportSize(), useReviewFocus.getState().focus)
}

/** focusForCamera's rule, for a camera, a stage and the level held now */
export function levelAt(
  model: { groups: { id: string; box: Box; tests: { testId: string; box: Box }[] }[] },
  vp: Viewport,
  stage: { width: number; height: number },
  now: ReviewFocus,
): ReviewFocus {
  const fitZoom = (box: Box) => fitBox(box, stage, reviewInsets(), FIT_LIMITS).zoom
  const middle = {
    x: (reviewInsets().left + (stage.width - reviewInsets().right - reviewInsets().left) / 2 - vp.x) / vp.zoom,
    y: (reviewInsets().top + (stage.height - reviewInsets().bottom - reviewInsets().top) / 2 - vp.y) / vp.zoom,
  }
  const nearest = <T extends { box: Box }>(items: T[]) =>
    items.reduce<T | undefined>(
      (best, item) => (!best || distance(item.box, middle) < distance(best.box, middle) ? item : best),
      undefined,
    )
  const group = nearest(model.groups)
  if (!group) return { level: 'app' }
  const test = nearest(group.tests)
  // a group of one or two tests fits at nearly a test's zoom, so a test needs the zoom past its
  // group's too, unless it is the test in focus already, or the camera is at the test's own fit
  const held = now.level === 'test' && now.testId === test?.testId
  if (
    test &&
    vp.zoom >= TEST_AT * fitZoom(test.box) &&
    (held || vp.zoom > PAST_GROUP * fitZoom(group.box) || atTestFit(vp, test.box, group.box, stage))
  )
    return { level: 'test', testId: test.testId }
  if (vp.zoom >= GROUP_AT * fitZoom(group.box)) return { level: 'group', groupId: group.id }
  return { level: 'app' }
}

/* entering the canvas (Stage, on page entry): a link to a frame, the camera saved from the last
   visit, or neither. The frames' HTML, where the review is read from, may still be on its way, so
   the entry settles once all of it is there, and until then nothing of the review draws
   (useReviewReady; CanvasPage shows a light loading screen): a link to a test or a group opens on
   it, fitted as a click on it fits it; a first visit opens on the overview, fitted as Esc fits it;
   and a saved camera (a reload, even mid-glide, Back, a second visit) keeps its place and shows
   the level it is at, by the same rule as after a hand pan. Either way the sidebar and the canvas
   agree from the first paint that draws the review, and nothing the reviewer does is undone, since
   there is nothing to do before it. */
export type ReviewEntry = { kind: 'first' } | { kind: 'saved' } | { kind: 'frame'; frameId: string }

let entering: { entry: ReviewEntry; canvasId: string; off: () => void } | null = null

export function enterReview(entry: ReviewEntry) {
  const canvasId = useStore.getState().canvas?.id
  if (!canvasId) return
  // a camera kept as it is (review mode turned on live, the page effect running again) on a review
  // that has settled: nothing to settle
  if (entry.kind === 'saved' && !entering && useReviewFocus.getState().ready === canvasId) return
  leaveReview()
  // the store changes as the frames' HTML comes in, in batches: settle on the change that completes it
  entering = { entry, canvasId, off: useStore.subscribe(settleEntry) }
  settleEntry()
}

/** the canvas closes or leaves review mode: the next entry starts afresh */
export function leaveReview() {
  entering?.off()
  entering = null
  if (useReviewFocus.getState().ready !== null) useReviewFocus.setState({ ready: null })
}

function settleEntry() {
  if (!entering) return
  const state = useStore.getState()
  if (state.canvas?.id !== entering.canvasId) return leaveReview()
  // the review is read from every frame's HTML
  if (!state.canvas.frames.every((f) => frameHtmlReady(state, f.id))) return
  const { entry, canvasId, off } = entering
  off()
  entering = null
  /* the review as the reviewer's layout places it: the map moves every frame */
  const model = reviewView(state.canvas.frames, useReviewLayout.getState().layout).model
  if (model) {
    const linked = entry.kind === 'frame' ? linkedLevel(model, entry.frameId) : null
    if (linked) {
      // its own camera write is the entry's, not a hand's
      flyingUntil = performance.now() + 150
      useStore.getState().setViewport(reviewFit(linked.box))
      setFocus(linked.focus)
    } else {
      /* a kept camera stays, unless it shows none of the review (kept in another layout's places) */
      if (entry.kind !== 'saved' || !showsAny(model.box)) useStore.getState().setViewport(reviewFit(model.box))
      setFocus(focusForCamera(model))
    }
  }
  useReviewFocus.setState({ ready: canvasId })
}

/** whether the camera shows any of a box */
function showsAny(box: Box) {
  const vp = useCamera.getState().viewport
  const stage = stageViewportSize()
  const left = -vp.x / vp.zoom
  const top = -vp.y / vp.zoom
  return (
    box.x < left + stage.width / vp.zoom &&
    box.x + box.width > left &&
    box.y < top + stage.height / vp.zoom &&
    box.y + box.height > top
  )
}

/** the level a link to a frame opens on: its test, or its group; else none (the overview) */
function linkedLevel(model: ReviewModel, frameId: string): { focus: ReviewFocus; box: Box } | null {
  const test = model.tests.find((t) => t.frameId === frameId)
  if (test) return { focus: { level: 'test', testId: test.testId }, box: test.box }
  const group = model.groups.find((g) => g.frameId === frameId)
  return group ? { focus: { level: 'group', groupId: group.id }, box: group.box } : null
}

/** Follow the camera: a hand pan or zoom that settles on another group or test moves the level. */
export function useFollowCamera(model: ReviewModel | null) {
  useEffect(() => {
    if (!model) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const settle = () => setFocus(focusForCamera(model))
    const unsubscribe = useCamera.subscribe(() => {
      clearTimeout(timer)
      // the camera's moves while it flies to a level are that level's, not a hand's
      if (performance.now() < flyingUntil) return
      timer = setTimeout(settle, 160)
    })
    return () => {
      clearTimeout(timer)
      unsubscribe()
    }
  }, [model])
}

/** The test, group and level in focus, read against the model (a test or group that is gone reads
 *  as the level above it). */
export function focusedParts(model: ReviewModel, focus: ReviewFocus) {
  const test = focus.level === 'test' ? model.tests.find((t) => t.testId === focus.testId) : undefined
  const group =
    focus.level === 'group'
      ? model.groups.find((g) => g.id === focus.groupId)
      : test
        ? model.groups.find((g) => g.id === test.groupId)
        : undefined
  const level: ReviewFocus['level'] = test ? 'test' : group ? 'group' : 'app'
  return { level, group, test }
}

/* A save that moves on when it lands (Accept, Submit) moves on only from the view it started in:
   any level change since (even away and back), or a later move asked for (another save, a Cancel),
   makes it stale. */
let movesAsked = 0

/** Starts a move; the answer says, when its save lands, whether the view is still the one it left. */
export function startMove(): () => boolean {
  const mine = ++movesAsked
  const moves = useReviewFocus.getState().moves
  return () => movesAsked === mine && useReviewFocus.getState().moves === moves
}

/** a Cancel: the move in flight lands without moving on */
export function dropMoves() {
  movesAsked++
}
