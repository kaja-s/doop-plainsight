/* plainsight review mode: which level the review is at (the app, one group, one test) and the
   camera that goes with it. The sidebar and the breadcrumb move the camera (goApp, goGroup,
   goTest); zooming or panning by hand moves the level (useFollowCamera), so the sidebar always
   describes what the canvas shows. */
import { useEffect } from 'react'
import { create } from 'zustand'
import { useCamera } from '../lib/camera'
import { stageViewportSize } from '../lib/framePlacement'
import { useStore } from '../lib/store'
import { fitBox } from '../lib/viewFit'
import type { Box, ReviewModel } from './reviewModel'
import { REVIEW_INSETS } from './reviewLayout'

export type ReviewFocus = { level: 'app' } | { level: 'group'; groupId: string } | { level: 'test'; testId: string }

export const useReviewFocus = create<{ focus: ReviewFocus }>(() => ({ focus: { level: 'app' } }))

/** every level change glides there (Stage's fly-to, ease-in-out), fitted with padding */
export const FLY_MS = 400
/* while it glides, and a little after: the level it lands on is the one asked for, not one read
   from the frames it passes on the way */
let flyingUntil = 0

function flyTo(box: Box) {
  // reduced motion: the camera jumps (a 1 ms glide, since 0 reads as "default"); the opacity fades stay
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const duration = reduce ? 1 : FLY_MS
  flyingUntil = performance.now() + duration + 150
  useStore.getState().requestFlyToBox(box, duration)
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

/** the zoom that fits a box into the part of the stage the sidebar leaves */
function fitZoom(box: Box): number {
  return fitBox(box, stageViewportSize(), REVIEW_INSETS, { min: 0, max: Infinity }).zoom
}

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
