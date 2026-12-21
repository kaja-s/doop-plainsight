/* plainsight review mode's second layout, the map: the app in the middle of the canvas and its areas
   round it, each area a tinted panel holding its groups, each group a box with its tests on it in
   rows. The first layout, the grid, is the one push_doop wrote (the frames where they are).

   Nothing here moves a frame for good: the map is worked out from the frames as they are and laid
   over them while the reviewer has it on (FrameStack draws `placedFrames`, the review model reads
   them too). Review mode draws every frame inert, so nothing can write the borrowed places back. */
import { create } from 'zustand'
import type { Frame } from '../../shared/types'
import type { Box, ReviewModel } from './reviewModel'

export type ReviewLayout = 'grid' | 'map'
const KEY = 'plainsight:review-layout'

function storedLayout(): ReviewLayout {
  try {
    return localStorage.getItem(KEY) === 'map' ? 'map' : 'grid'
  } catch {
    return 'grid'
  }
}

export const useReviewLayout = create<{ layout: ReviewLayout }>(() => ({
  layout: storedLayout(),
}))

export function setReviewLayout(layout: ReviewLayout) {
  useReviewLayout.setState({ layout })
  try {
    localStorage.setItem(KEY, layout)
  } catch {
    /* private mode: the layout lasts the visit */
  }
}

/** the band over a group's tests that its title sits in, world px: it grows with the group, so the
 *  title (screen px, on ReviewMarks' card) has room over the tests at the zoom that fits the group */
export const groupHead = (width: number) => Math.max(120, width * 0.06)

/* sizes in world px, the same scale as the test frames (a laptop screen at half size is 720 wide) */
const GROUP = { pad: 32, gap: 32, rowMin: 2400 }
const AREA = { head: 150, pad: 48, gap: 48 }
/** the app's card is sized to the map, so it reads like an area from the overview, not bigger */
const HUB = { min: 1500, ofStep: 0.9, aspect: 0.5 }

export interface MapArea {
  title: string
  cluster: number
  box: Box
  tests: number
  accepted: number
}

export interface MapPlan {
  /** where each frame goes: tests and group frames (a group frame takes its whole box) */
  frames: Map<string, Box>
  areas: MapArea[]
  hub: Box
}

const centre = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })

/** A group's tests in rows, in their order, each row as wide as the widest test or 2400px. */
function groupLayout(tests: { frameId: string; box: Box }[]) {
  const row = Math.max(GROUP.rowMin, ...tests.map((t) => t.box.width))
  const at = new Map<string, { x: number; y: number }>()
  let x = 0
  let y = 0
  let rowH = 0
  let width = 0
  for (const t of tests) {
    if (x > 0 && x + t.box.width > row) {
      y += rowH + GROUP.gap
      x = 0
      rowH = 0
    }
    at.set(t.frameId, { x, y })
    x += t.box.width + GROUP.gap
    rowH = Math.max(rowH, t.box.height)
    width = Math.max(width, x - GROUP.gap)
  }
  const head = groupHead(width)
  return { at, head, width: width + 2 * GROUP.pad, height: head + y + rowH + GROUP.pad }
}

/** pushes boxes apart (never the fixed one) until none overlap, each staying near where it was */
function separate(boxes: { cx: number; cy: number; w: number; h: number; fixed?: boolean }[], margin: number) {
  for (let round = 0; round < 500; round++) {
    let moved = false
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!
        const b = boxes[j]!
        const ox = (a.w + b.w) / 2 + margin - Math.abs(a.cx - b.cx)
        const oy = (a.h + b.h) / 2 + margin - Math.abs(a.cy - b.cy)
        if (ox <= 0 || oy <= 0) continue
        moved = true
        const across = ox < oy
        const push = (across ? ox : oy) / (a.fixed || b.fixed ? 1 : 2)
        const sign = across ? Math.sign(b.cx - a.cx || 1) : Math.sign(b.cy - a.cy || 1)
        if (!a.fixed) {
          if (across) a.cx -= sign * push
          else a.cy -= sign * push
        }
        if (!b.fixed) {
          if (across) b.cx += sign * push
          else b.cy += sign * push
        }
      }
    if (!moved) break
  }
}

/** room between two groups' blocks in the grid, world px */
const GRID_GAP = 48

/** The grid: the groups in push_doop's columns, each block sized to its tests (reviewModel's
 *  groupBox, a band for the title over them), pushed down, top to bottom, until no two meet. Only
 *  ever down, so the columns and the reading order stay as pushed. */
export function planGrid(model: ReviewModel): Map<string, Box> {
  const places = new Map<string, Box>()
  const done: Box[] = []
  for (const g of [...model.groups].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)) {
    const box = { ...g.box }
    for (let moved = true; moved;) {
      moved = false
      for (const d of done)
        if (
          box.x < d.x + d.width + GRID_GAP &&
          d.x < box.x + box.width + GRID_GAP &&
          box.y < d.y + d.height + GRID_GAP &&
          d.y < box.y + box.height + GRID_GAP
        ) {
          box.y = d.y + d.height + GRID_GAP
          moved = true
        }
    }
    done.push(box)
    const dy = box.y - g.box.y
    if (g.frameId) places.set(g.frameId, box)
    for (const t of g.tests) places.set(t.frameId, { ...t.box, y: t.box.y + dy })
  }
  return places
}

/** The map for a review model read from the frames where they are (the grid). */
export function planMap(model: ReviewModel): MapPlan {
  /* the areas in the spec's order, each with its groups */
  const areas: {
    title: string
    cluster: number
    groups: ReviewModel['groups']
  }[] = []
  for (const g of model.groups) {
    const last = areas.at(-1)
    if (last && last.title === g.areaTitle && last.cluster === g.cluster) last.groups.push(g)
    else areas.push({ title: g.areaTitle, cluster: g.cluster, groups: [g] })
  }

  /* each area's panel: its groups one under another */
  const panels = areas.map((a) => {
    const groups = a.groups.map((g) => ({
      group: g,
      layout: groupLayout(g.tests),
    }))
    const inner = Math.max(...groups.map((g) => g.layout.width))
    const height =
      AREA.head + groups.reduce((n, g) => n + g.layout.height, 0) + AREA.gap * (groups.length - 1) + AREA.pad
    return {
      area: a,
      groups,
      w: inner + 2 * AREA.pad,
      h: height,
      cx: 0,
      cy: 0,
    }
  })

  /* a sunflower round the app: the first areas closest, each 137.5° on from the last, then apart */
  const step = panels.length
    ? [...panels].map((p) => Math.max(p.w, p.h)).sort((a, b) => a - b)[panels.length >> 1]! * 0.55
    : 0
  const hubW = Math.max(HUB.min, step * HUB.ofStep)
  const hub = { cx: 0, cy: 0, w: hubW, h: hubW * HUB.aspect, fixed: true }
  const turn = Math.PI * (3 - Math.sqrt(5))
  panels.forEach((p, k) => {
    const r = hub.w * 0.6 + step * Math.sqrt(k + 1)
    const a = k * turn - Math.PI / 2
    p.cx = Math.cos(a) * r * 1.25
    p.cy = Math.sin(a) * r
  })
  separate([hub, ...panels], 240)

  const frames = new Map<string, Box>()
  const out: MapArea[] = []
  for (const p of panels) {
    const left = p.cx - p.w / 2
    const top = p.cy - p.h / 2
    let y = top + AREA.head
    for (const { group, layout } of p.groups) {
      const gx = left + AREA.pad
      if (group.frameId)
        frames.set(group.frameId, {
          x: gx,
          y,
          width: layout.width,
          height: layout.height,
        })
      for (const t of group.tests) {
        const at = layout.at.get(t.frameId)!
        frames.set(t.frameId, {
          x: gx + GROUP.pad + at.x,
          y: y + layout.head + at.y,
          width: t.box.width,
          height: t.box.height,
        })
      }
      y += layout.height + AREA.gap
    }
    const tests = p.area.groups.flatMap((g) => g.tests)
    out.push({
      title: p.area.title,
      cluster: p.area.cluster,
      box: { x: left, y: top, width: p.w, height: p.h },
      tests: tests.length,
      accepted: tests.filter((t) => t.status === 'accepted').length,
    })
  }
  return {
    frames,
    areas: out,
    hub: { x: -hub.w / 2, y: -hub.h / 2, width: hub.w, height: hub.h },
  }
}

/** The frames with the map's places in, or the frames as they are if the map has none for them. */
export function placeFrames(frames: readonly Frame[], places: Map<string, Box>): Frame[] {
  return frames.map((f) => {
    const to = places.get(f.id)
    return to ? { ...f, x: to.x, y: to.y, width: to.width, height: to.height } : f
  })
}

export { centre }

/** Where a line from a box's middle towards `to` leaves the box. */
export function edgeToward(b: Box, to: { x: number; y: number }) {
  const c = centre(b)
  const dx = to.x - c.x
  const dy = to.y - c.y
  const k = Math.min(Math.abs(b.width / 2 / (dx || 1e-9)), Math.abs(b.height / 2 / (dy || 1e-9)))
  return { x: c.x + dx * k, y: c.y + dy * k }
}
