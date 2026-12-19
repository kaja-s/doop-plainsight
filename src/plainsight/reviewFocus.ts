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

/** the camera's glide to a box (Stage's fly-to), and a little after it: the level it lands on is
 *  the one asked for, not one read from the frames it passes on the way */
const FLY_MS = 800
let flyingUntil = 0

function flyTo(box: Box) {
  flyingUntil = performance.now() + FLY_MS
  useStore.getState().requestFlyToBox(box)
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

/** the zoom that fits a box into the part of the stage the sidebar leaves */
function fitZoom(box: Box): number {
  return fitBox(box, stageViewportSize(), REVIEW_INSETS, { min: 0, max: Infinity }).zoom
}

/* how close to a box's own fit the camera must be to be at its level: a test at nearly its fit
   (the camera a click on it lands on), a group at well under its own, so a group of one test
   still reads as the group when it is fitted */
const TEST_AT = 0.9
const GROUP_AT = 0.6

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
  if (test && vp.zoom >= TEST_AT * fitZoom(test.box)) return { level: 'test', testId: test.testId }
  if (vp.zoom >= GROUP_AT * fitZoom(group.box)) return { level: 'group', groupId: group.id }
  return { level: 'app' }
}

/** Follow the camera: a hand pan or zoom that settles on another group or test moves the level. */
export function useFollowCamera(model: ReviewModel | null) {
  useEffect(() => {
    if (!model) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const settle = () => {
      if (performance.now() < flyingUntil) return
      setFocus(focusForCamera(model))
    }
    const unsubscribe = useCamera.subscribe(() => {
      clearTimeout(timer)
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
