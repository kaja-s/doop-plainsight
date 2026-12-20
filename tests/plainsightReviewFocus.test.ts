// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import type { FrameApproval } from '../shared/types'
import { holds } from '../src/plainsight/reviewActions'
import { dropMoves, levelAt, startMove, useReviewFocus } from '../src/plainsight/reviewFocus'
import { REVIEW_FIT_MAX_ZOOM, REVIEW_INSETS } from '../src/plainsight/reviewLayout'
import { withoutScripts } from '../src/plainsight/reviewStates'
import { fitBox } from '../src/lib/viewFit'
import { MIN_ZOOM } from '../src/lib/layoutZoom'

/* plainsight review mode: the level a camera reads as, a save that lands after the reviewer moved,
   a conflict that already holds, and the thumbnail's HTML */

const stage = { width: 1440, height: 900 }
const fit = (box: { x: number; y: number; width: number; height: number }) =>
  fitBox(box, stage, REVIEW_INSETS, { min: MIN_ZOOM, max: REVIEW_FIT_MAX_ZOOM })

/* a group of one test: the group's frame (its title) above the test, as push_doop lays it out */
const test = { testId: 'edit:rename', box: { x: 40, y: 120, width: 1600, height: 700 } }
const oneTestGroup = { id: 'edit', box: { x: 0, y: 0, width: 1680, height: 860 }, tests: [test] }
const other = {
  id: 'add',
  box: { x: 0, y: 1000, width: 1680, height: 860 },
  tests: [{ testId: 'add:one', box: { x: 40, y: 1120, width: 1600, height: 700 } }],
}
const model = { groups: [oneTestGroup, other] }
const app = { level: 'app' } as const

describe('levelAt', () => {
  it('reads a camera at a test’s fit as the test, in a group of one, with no test held (a reload)', () => {
    expect(levelAt(model, fit(test.box), stage, app)).toEqual({ level: 'test', testId: 'edit:rename' })
  })

  it('reads the group’s own fit as the group', () => {
    expect(levelAt(model, fit(oneTestGroup.box), stage, app)).toEqual({ level: 'group', groupId: 'edit' })
  })

  it('leaves a hand pan off a test’s fit to the zoom rule: the group, unless the test is held', () => {
    const at = fit(test.box)
    const nudged = { ...at, x: at.x - 60, y: at.y + 40 }
    expect(levelAt(model, nudged, stage, app)).toEqual({ level: 'group', groupId: 'edit' })
    expect(levelAt(model, nudged, stage, { level: 'test', testId: 'edit:rename' })).toEqual({
      level: 'test',
      testId: 'edit:rename',
    })
  })

  it('reads a zoomed-out camera as the app', () => {
    expect(levelAt(model, { x: 0, y: 0, zoom: 0.05 }, stage, app)).toEqual(app)
  })
})

describe('startMove', () => {
  const moveLevel = () => useReviewFocus.setState((s) => ({ moves: s.moves + 1 }))

  it('is current while the view is untouched', () => {
    expect(startMove()()).toBe(true)
  })

  it('goes stale on any level change, even away and back', () => {
    const current = startMove()
    moveLevel() // Next
    moveLevel() // Previous: back on the same test
    expect(current()).toBe(false)
  })

  it('goes stale on a later move or a Cancel', () => {
    const first = startMove()
    const second = startMove()
    expect(first()).toBe(false)
    expect(second()).toBe(true)
    dropMoves()
    expect(second()).toBe(false)
  })
})

describe('holds', () => {
  const review = { statusId: 's-review', category: 'review' } as unknown as FrameApproval
  const approved = { statusId: 's-ok', category: 'approved' } as unknown as FrameApproval

  it('takes a conflict whose frame is already where the move puts it as done', () => {
    expect(holds({ approval: review }, { to: 'to-review' })).toBe(true)
    expect(holds({ approval: approved }, { to: 'accepted' })).toBe(true)
    expect(holds({ approval: { ...review, note: 'Wrong' } }, { to: 'flagged', note: ' Wrong ' })).toBe(true)
  })

  it('takes any other as a conflict', () => {
    expect(holds({ approval: approved }, { to: 'to-review' })).toBe(false)
    expect(holds({ approval: { ...review, note: 'Other' } }, { to: 'flagged', note: 'Wrong' })).toBe(false)
    expect(holds({ approval: { ...review, note: 'Wrong' } }, { to: 'to-review' })).toBe(false)
  })
})

describe('withoutScripts', () => {
  it('drops scripts and inline handlers, and keeps the rest', () => {
    const html =
      '<html><head><script src="a.js"></script><SCRIPT>alert(1)</SCRIPT ><style>p{}</style></head>' +
      '<body onload="go()"><button class="b" onclick=\'x()\' onMouseOver=y>Save</button><p>one=two</p></body></html>'
    expect(withoutScripts(html)).toBe(
      '<html><head><style>p{}</style></head><body><button class="b">Save</button><p>one=two</p></body></html>',
    )
  })
})
