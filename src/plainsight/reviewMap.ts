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

/** the map, unless the reviewer last picked the grid */
function storedLayout(): ReviewLayout {
  try {
    return localStorage.getItem(KEY) === 'grid' ? 'grid' : 'map'
  } catch {
    return 'map'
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
export const groupHead = (width: number) => Math.max(104, width * 0.04)

/* sizes in world px, the same scale as the test frames (a laptop screen at half size is 720 wide) */
const GROUP = { pad: 32, gap: 32 }
/** a group's padding round its tests, world px: where its title starts on the map */
export const GROUP_PAD = GROUP.pad
/* an area's name is on its tag, outside the panel, so the panel keeps no band for it */
const AREA = { head: 48, pad: 48, gap: 48 }
/** the app's card is sized to the map, so it reads like an area from the overview, not bigger */
const HUB = { min: 1500, ofStep: 1.6, aspect: 0.5 }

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

/** how much wider than tall a group or an area is packed: a laptop screen's shape, about */
const ASPECT = 1.5

/** Boxes in rows, in their order, each row about as wide as makes the whole ASPECT times as wide
 *  as tall (never narrower than the widest box): where each goes, and the size of the lot. */
function shelves(sizes: { w: number; h: number }[], gap: number) {
  const area = sizes.reduce((n, b) => n + (b.w + gap) * (b.h + gap), 0)
  const row = Math.max(...sizes.map((b) => b.w), Math.sqrt(area * ASPECT))
  const at: { x: number; y: number }[] = []
  let x = 0
  let y = 0
  let rowH = 0
  let width = 0
  for (const b of sizes) {
    if (x > 0 && x + b.w > row) {
      y += rowH + gap
      x = 0
      rowH = 0
    }
    at.push({ x, y })
    x += b.w + gap
    rowH = Math.max(rowH, b.h)
    width = Math.max(width, x - gap)
  }
  return { at, width, height: y + rowH }
}

/** A group's tests in rows, in their order, under a band for the group's title. */
function groupLayout(tests: { frameId: string; box: Box }[]) {
  const packed = shelves(
    tests.map((t) => ({ w: t.box.width, h: t.box.height })),
    GROUP.gap,
  )
  const at = new Map(tests.map((t, i) => [t.frameId, packed.at[i]!]))
  const head = groupHead(packed.width)
  return { at, head, width: packed.width + 2 * GROUP.pad, height: head + packed.height + GROUP.pad }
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

/* room in the grid, world px: between two groups of an area, and between two areas */
const GRID = { gap: 64, areaGap: 400, areaMin: 1 }

/** The grid: the areas in the spec's order, wrapped into rows to a screen's shape; in each area its
 *  groups side by side, wrapped the same way; in each group its tests in rows (groupLayout). Not
 *  push_doop's columns: those run many screens tall, so the overview showed slivers. */
export function planGrid(model: ReviewModel): Map<string, Box> {
  const areas: ReviewModel['groups'][] = []
  for (const g of model.groups) {
    const last = areas.at(-1)
    if (last && last[0]!.areaTitle === g.areaTitle && last[0]!.cluster === g.cluster) last.push(g)
    else areas.push([g])
  }
  const blocks = areas.map((groups) => {
    const laid = groups.map((g) => ({ group: g, layout: groupLayout(g.tests) }))
    const packed = shelves(
      laid.map((g) => ({ w: g.layout.width, h: g.layout.height })),
      GRID.gap,
    )
    return { laid, packed }
  })
  /* a narrow area is laid out at least AREA_MIN of the middle area's width, so its tag has room at
     the zoom that fits the grid; it keeps its own groups where they are, at its left */
  const widths = blocks.map((b) => b.packed.width).sort((a, b) => a - b)
  const least = (widths[widths.length >> 1] ?? 0) * GRID.areaMin
  const placed = shelves(
    blocks.map((b) => ({ w: Math.max(b.packed.width, least), h: b.packed.height })),
    GRID.areaGap,
  )
  const places = new Map<string, Box>()
  blocks.forEach(({ laid, packed }, i) => {
    const area = placed.at[i]!
    laid.forEach(({ group, layout }, j) => {
      const gx = area.x + packed.at[j]!.x
      const gy = area.y + packed.at[j]!.y
      if (group.frameId) places.set(group.frameId, { x: gx, y: gy, width: layout.width, height: layout.height })
      for (const t of group.tests) {
        const at = layout.at.get(t.frameId)!
        places.set(t.frameId, {
          x: gx + GROUP.pad + at.x,
          y: gy + layout.head + at.y,
          width: t.box.width,
          height: t.box.height,
        })
      }
    })
  })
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

  /* each area's panel: its groups in rows under the area's own band */
  const panels = areas.map((a) => {
    const groups = a.groups.map((g) => ({ group: g, layout: groupLayout(g.tests) }))
    const packed = shelves(
      groups.map((g) => ({ w: g.layout.width, h: g.layout.height })),
      AREA.gap,
    )
    return {
      area: a,
      groups: groups.map((g, i) => ({ ...g, at: packed.at[i]! })),
      w: packed.width + 2 * AREA.pad,
      h: AREA.head + packed.height + AREA.pad,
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
  /* room for an area's tag between panels, at the zoom that fits the map */
  separate([hub, ...panels], Math.max(240, step * 0.3))

  const frames = new Map<string, Box>()
  const out: MapArea[] = []
  for (const p of panels) {
    const left = p.cx - p.w / 2
    const top = p.cy - p.h / 2
    for (const { group, layout, at: g } of p.groups) {
      const gx = left + AREA.pad + g.x
      const gy = top + AREA.head + g.y
      if (group.frameId) frames.set(group.frameId, { x: gx, y: gy, width: layout.width, height: layout.height })
      for (const t of group.tests) {
        const at = layout.at.get(t.frameId)!
        frames.set(t.frameId, {
          x: gx + GROUP.pad + at.x,
          y: gy + layout.head + at.y,
          width: t.box.width,
          height: t.box.height,
        })
      }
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
