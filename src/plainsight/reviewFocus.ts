/* plainsight review mode: which level the review is at (the app, one group, one test) and the
   camera that goes with it. The sidebar and the breadcrumb move the camera (goApp, goGroup,
   goTest); zooming or panning by hand moves the level (useFollowCamera), so the sidebar always
   describes what the canvas shows. */
import { useEffect, useLayoutEffect } from 'react'
import { create } from 'zustand'
import { useCamera, type Viewport } from '../lib/camera'
import { stageViewportSize } from '../lib/framePlacement'
import { frameHtmlReady } from '../lib/pages'
import { MAX_ZOOM, MIN_ZOOM } from '../lib/layoutZoom'
import { useStore } from '../lib/store'
import { fitBox } from '../lib/viewFit'
import type { Frame } from '../../shared/types'
import { buildReviewModel, type Box, type ReviewModel } from './reviewModel'
import { REVIEW_FIT_MAX_ZOOM, REVIEW_INSETS } from './reviewLayout'

export type ReviewFocus = { level: 'app' } | { level: 'group'; groupId: string } | { level: 'test'; testId: string }

export const useReviewFocus = create<{ focus: ReviewFocus }>(() => ({ focus: { level: 'app' } }))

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
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (zooming?.zoom ?? from.zoom) * ZOOM_STEP ** direction))
  if (zooming) cancelAnimationFrame(zooming.raf)
  zooming = null
  const stage = stageViewportSize()
  const cx = REVIEW_INSETS.left + (stage.width - REVIEW_INSETS.left - REVIEW_INSETS.right) / 2
  const cy = REVIEW_INSETS.top + (stage.height - REVIEW_INSETS.top - REVIEW_INSETS.bottom) / 2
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
  return direction === 1 ? zoom >= MAX_ZOOM : zoom <= MIN_ZOOM
}

function setFocus(focus: ReviewFocus) {
  const current = useReviewFocus.getState().focus
  if (JSON.stringify(current) !== JSON.stringify(focus)) useReviewFocus.setState({ focus })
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
export function clickAt(model: ReviewModel, at: { x: number; y: number }) {
  const { level, group, test } = focusedParts(model, useReviewFocus.getState().focus)
  const hitGroup = model.groups.find((g) => inside(g.box, at))
  if (!hitGroup) return goUp(model)
  if (level === 'app' || hitGroup.id !== group?.id) return goGroup(model, hitGroup.id)
  const hitTest = hitGroup.tests.find((t) => inside(t.box, at))
  if (hitTest && hitTest.testId !== test?.testId) return goTest(model, hitTest.testId)
  if (!hitTest && level === 'test') goUp(model)
}

/** the camera that fits a box into the part of the stage the sidebar leaves: where a glide to it
 *  lands (Stage fits a box with the same insets and cap) */
function reviewFit(box: Box): Viewport {
  return fitBox(box, stageViewportSize(), REVIEW_INSETS, { min: MIN_ZOOM, max: REVIEW_FIT_MAX_ZOOM })
}

const fitZoom = (box: Box) => reviewFit(box).zoom

/* how close to a box's own fit the camera must be to be at its level: a test at nearly its fit
   (the camera a click on it lands on), a group at well under its own, so a group of one test
   still reads as the group when it is fitted */
const TEST_AT = 0.9
const GROUP_AT = 0.6
const PAST_GROUP = 1.15

const distance = (b: Box, p: { x: number; y: number }) =>
  Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.width), Math.max(b.y - p.y, 0, p.y - b.y - b.height))

/** The level the camera shows: the test or group nearest the middle of the open stage, when the
 *  zoom is close to its fit; else the app. */
export function focusForCamera(model: ReviewModel): ReviewFocus {
  const vp = useCamera.getState().viewport
  const stage = stageViewportSize()
  const middle = {
    x: (REVIEW_INSETS.left + (stage.width - REVIEW_INSETS.right - REVIEW_INSETS.left) / 2 - vp.x) / vp.zoom,
    y: (REVIEW_INSETS.top + (stage.height - REVIEW_INSETS.bottom - REVIEW_INSETS.top) / 2 - vp.y) / vp.zoom,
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
  // group's too, unless it is the test in focus already
  const now = useReviewFocus.getState().focus
  const held = now.level === 'test' && now.testId === test?.testId
  if (test && vp.zoom >= TEST_AT * fitZoom(test.box) && (held || vp.zoom > PAST_GROUP * fitZoom(group.box)))
    return { level: 'test', testId: test.testId }
  if (vp.zoom >= GROUP_AT * fitZoom(group.box)) return { level: 'group', groupId: group.id }
  return { level: 'app' }
}

/* entering the canvas (Stage, on page entry): the camera saved from the last visit, or none. The
   frames' HTML, where the review is read from, may still be on its way, so the entry settles once
   all of it is there: a first visit opens on the overview, fitted as Esc fits it, and a saved
   camera (a reload, even mid-glide, Back, a second visit) keeps its place and shows the level it is
   at, by the same rule as after a hand pan. Either way the sidebar and the canvas agree from the
   first paint that draws the review. */
let entering: { restored: boolean } | null = null

export function enterReview(frames: readonly Frame[], restored: boolean) {
  entering = { restored }
  const model = buildReviewModel(frames)
  if (model) settleEntry(model)
}

function settleEntry(model: ReviewModel) {
  if (!entering) return
  // the review is read from every frame's HTML, which comes in batches
  const state = useStore.getState()
  if (!state.canvas?.frames.every((f) => frameHtmlReady(state, f.id))) return
  const { restored } = entering
  entering = null
  if (!restored) useStore.getState().setViewport(reviewFit(model.box))
  setFocus(focusForCamera(model))
}

/** Follow the camera: a hand pan or zoom that settles on another group or test moves the level. */
export function useFollowCamera(model: ReviewModel | null) {
  /* before the paint that first draws the review */
  useLayoutEffect(() => {
    if (model) settleEntry(model)
  }, [model])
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
