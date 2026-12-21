/* plainsight review mode: what the canvas's frames are, read from the metadata plainsight's
   scripts/push_doop.mjs writes into each one, `<script type="application/json"
   id="plainsight-meta">`: its level (app, area, group, test), the group it belongs to and the
   text the review sidebar shows. doop cannot nest frames, so the levels are a reading of flat
   frames; the boxes come from where the frames are. */
import { useMemo } from 'react'
import type { Frame, FrameApproval } from '../../shared/types'
import { reviewStatusOf, type ReviewStatus } from '../../shared/reviewStatus'
import { useStore } from '../lib/store'
import { clusterIndexes } from './reviewClusters'
import {
  groupHead,
  planGrid,
  planMap,
  placeFrames,
  useReviewLayout,
  type MapArea,
  type MapPlan,
  type ReviewLayout,
} from './reviewMap'

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface ReviewTest {
  frameId: string
  testId: string
  title: string
  /** one sentence: what the test shows (map.json's summary) */
  summary: string
  /** the scenario text of the .plain test, word for word: its description and its steps */
  description: string
  steps: string[]
  action: string | null
  stale: boolean
  groupId: string
  box: Box
  approval: FrameApproval | null | undefined
  status: ReviewStatus
  /** the frame's HTML: the states the sidebar shows a thumbnail of */
  html: string
}

export interface ReviewGroup {
  id: string
  title: string
  description: string
  areaTitle: string
  /** its area's tint (reviewClusters) */
  cluster: number
  /** the group's frame, and the box around it and its tests */
  frameId: string | null
  box: Box
  tests: ReviewTest[]
  accepted: number
}

export interface ReviewModel {
  title: string
  description: string
  groups: ReviewGroup[]
  /** every test in reading order: group by group */
  tests: ReviewTest[]
  accepted: number
  /** the box around every group */
  box: Box
  frameIds: { app: string | null; areas: string[] }
}

type Meta = Record<string, unknown> & { level?: string }

const META = /<script type="application\/json" id="plainsight-meta">([\s\S]*?)<\/script>/
const metaCache = new Map<string, { html: string; meta: Meta | null }>()

/** A frame's plainsight metadata, or null when it has none. Parsed once per HTML. */
export function frameMeta(frame: Pick<Frame, 'id' | 'html'>): Meta | null {
  const cached = metaCache.get(frame.id)
  if (cached?.html === frame.html) return cached.meta
  let meta: Meta | null = null
  const match = META.exec(frame.html)
  if (match) {
    try {
      meta = JSON.parse(match[1]!) as Meta
    } catch {
      meta = null
    }
  }
  metaCache.set(frame.id, { html: frame.html, meta })
  return meta
}

const str = (value: unknown) => (typeof value === 'string' ? value : '')
const boxOf = (f: Box): Box => ({
  x: f.x,
  y: f.y,
  width: f.width,
  height: f.height,
})

/** A group's block: round its tests, a band for its title over them, padding at the sides and
 *  bottom; from the group's frame only where it has no tests. Not the frame's own size: push_doop
 *  sizes it to a whole row, wider than the tests it holds. */
function groupBox(frame: Box | null, tests: Box[]): Box {
  if (!tests.length) return frame ? boxOf(frame) : union([])
  const inner = union(tests)
  /* reviewMap's GROUP.pad, so a block drawn round its tests is the box the layout gave it */
  const pad = 32
  const head = groupHead(inner.width)
  return {
    x: inner.x - pad,
    y: inner.y - head,
    width: inner.width + 2 * pad,
    height: inner.height + head + pad,
  }
}

export function union(boxes: Box[]): Box {
  if (!boxes.length) return { x: 0, y: 0, width: 1, height: 1 }
  const x = Math.min(...boxes.map((b) => b.x))
  const y = Math.min(...boxes.map((b) => b.y))
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  }
}

/** The review model of a canvas's frames, or null when none carries plainsight metadata. */
export function buildReviewModel(frames: readonly Frame[]): ReviewModel | null {
  let app: { frame: Frame; meta: Meta } | null = null
  const areas: string[] = []
  const groupFrames = new Map<string, { frame: Frame; meta: Meta }>()
  const tests: ReviewTest[] = []
  for (const frame of frames) {
    const meta = frameMeta(frame)
    if (!meta) continue
    if (meta.level === 'app') app = { frame, meta }
    else if (meta.level === 'area') areas.push(frame.id)
    else if (meta.level === 'group') groupFrames.set(str(meta.group), { frame, meta })
    else if (meta.level === 'test')
      tests.push({
        frameId: frame.id,
        testId: str(meta.testId),
        title: str(meta.title) || frame.name,
        summary: str(meta.summary),
        description: str(meta.description),
        steps: Array.isArray(meta.steps) ? meta.steps.map(str) : [],
        action: typeof meta.action === 'string' ? meta.action : null,
        stale: meta.stale === true,
        groupId: str(meta.group),
        box: boxOf(frame),
        approval: frame.approval,
        status: reviewStatusOf(frame.approval),
        html: frame.html,
      })
  }
  if (!tests.length && !groupFrames.size) return null

  /* groups in the app's order, else top to bottom, left to right */
  const ids = new Set([...groupFrames.keys(), ...tests.map((t) => t.groupId)])
  const appOrder = Array.isArray(app?.meta.groups) ? (app.meta.groups as unknown[]).map(str) : []
  const place = (id: string) => {
    const g = groupFrames.get(id)?.frame ?? tests.find((t) => t.groupId === id)?.box
    return g ? [g.y, g.x] : [0, 0]
  }
  const order = [...ids].sort((a, b) => {
    const ia = appOrder.indexOf(a)
    const ib = appOrder.indexOf(b)
    if (ia >= 0 || ib >= 0) return (ia < 0 ? Infinity : ia) - (ib < 0 ? Infinity : ib)
    const [ya, xa] = place(a)
    const [yb, xb] = place(b)
    return ya! - yb! || xa! - xb!
  })

  const groups: ReviewGroup[] = order.map((id) => {
    const g = groupFrames.get(id)
    const own = tests.filter((t) => t.groupId === id)
    const listed = Array.isArray(g?.meta.tests) ? (g.meta.tests as unknown[]).map(str) : []
    own.sort((a, b) => {
      const ia = listed.indexOf(a.testId)
      const ib = listed.indexOf(b.testId)
      if (ia >= 0 && ib >= 0) return ia - ib
      return a.box.y - b.box.y || a.box.x - b.box.x
    })
    return {
      id,
      title: str(g?.meta.title) || id,
      description: str(g?.meta.description),
      areaTitle: str(g?.meta.areaTitle),
      cluster: 0,
      frameId: g?.frame.id ?? null,
      box: groupBox(
        g?.frame ?? null,
        own.map((t) => t.box),
      ),
      tests: own,
      accepted: own.filter((t) => t.status === 'accepted').length,
    }
  })
  const clusters = clusterIndexes(groups)
  for (const g of groups) g.cluster = clusters.get(g.id) ?? 0
  const ordered = groups.flatMap((g) => g.tests)
  return {
    title: str(app?.meta.title) || 'App',
    description: str(app?.meta.description),
    groups,
    tests: ordered,
    accepted: ordered.filter((t) => t.status === 'accepted').length,
    box: union(groups.map((g) => g.box)),
    frameIds: { app: app?.frame.id ?? null, areas },
  }
}

export interface ReviewView {
  model: ReviewModel | null
  /** the map's plan, in the map layout */
  plan: MapPlan | null
  /** each area and the box round its groups (the map's panels), for its tag and a click on it */
  areas: MapArea[]
  /** the frames where the layout puts them */
  placed: readonly Frame[]
}

/* a test frame's HTML draws it as a white card; review mode lays its states straight on the group */
/* the step between two screens: a line the whole width between them, level with the screens' middles,
   an arrowhead touching the next screen, and the step's words centred above the line; push_doop draws
   it this way too, this brings frames pushed before up to date (the column keeps its 180px) */
const STEP_LINE =
  'body .states{gap:0;align-items:stretch}' +
  'body .action{position:relative;display:block;width:180px;padding:0}' +
  'body .action::before{content:"";position:absolute;left:0;right:1px;top:calc(50% + 10.5px);border-top:1.5px solid currentColor}' +
  'body .action::after{content:"";position:absolute;right:2px;top:calc(50% + 10.5px);width:9px;height:9px;border-top:1.5px solid currentColor;border-right:1.5px solid currentColor;transform:translateY(-50%) rotate(45deg)}' +
  'body .action p{position:absolute;left:12px;right:12px;bottom:calc(50% - 10.5px + 12px);text-align:center;text-wrap:balance;line-height:1.35}' +
  'body .action svg{display:none}'
/** the notice on a test whose snapshots are older than its text (push_doop's "Out of date" tag) */
export const STALE = 'Snapshots are older than the latest test change. Re-run the snapshots.'
/* a state's screen gets a visible edge (ps-border-strong): a white page on the white test card otherwise
   has none, as push_doop's own #e3e3e3 hairline barely shows */
const SHOT_EDGE = '.shot{border:1px solid #c6c6c6!important}'
const BARE = `<style>html,body{background:transparent!important}body{border-color:transparent!important}${SHOT_EDGE}${STEP_LINE}</style>`
const bareFrames = new WeakMap<Frame, Frame>()
function bare(f: Frame): Frame {
  if (frameMeta(f)?.level !== 'test') return f
  let out = bareFrames.get(f)
  if (!out) {
    /* frames pushed before push_doop said "Acceptance test" (the ***plain name) read the same */
    const html = f.html
      .replace('<span class="tag">Unexpected use</span>', '<span class="tag">Acceptance test</span>')
      /* and frames pushed before the review's wording settled read as push_doop writes them now */
      .replaceAll('<figcaption>Before</figcaption>', '<figcaption>Initial state</figcaption>')
      .replaceAll('<figcaption>After</figcaption>', '<figcaption>Expected result</figcaption>')
      .replaceAll('title="Before"', 'title="Initial state"')
      .replaceAll('title="After"', 'title="Expected result"')
      .replaceAll('<div class="action"><p>Then</p>', '<div class="action"><p>Next step</p>')
      .replace(/title="These states were taken[^"]*"/, `title="${STALE}"`)
    out = { ...f, html: html.includes('</head>') ? html.replace('</head>', BARE + '</head>') : BARE + html }
    bareFrames.set(f, out)
  }
  return out
}

const views = {
  grid: new WeakMap<readonly Frame[], ReviewView>(),
  map: new WeakMap<readonly Frame[], ReviewView>(),
}

/** The review of a canvas's frames in a layout: the grid keeps push_doop's columns with the blocks
 *  pushed apart; the map works out new places (reviewMap). Each reads the frames again where its
 *  layout puts them. One per frame list. */
export function reviewView(frames: readonly Frame[], layout: ReviewLayout): ReviewView {
  const hit = views[layout].get(frames)
  if (hit) return hit
  let view: ReviewView
  const grid = layout === 'grid' ? null : reviewView(frames, 'grid')
  if (!grid) {
    /* the frames where push_doop put them, read once to size the blocks, then read again with
       the blocks pushed apart (planGrid) */
    const pushed = buildReviewModel(frames)
    const placed = (pushed ? placeFrames(frames, planGrid(pushed)) : frames).map(bare)
    const model = pushed && buildReviewModel(placed)
    view = { model, plan: null, placed, areas: model ? areasOf(model) : [] }
  } else if (!grid.model) view = grid
  else {
    const plan = planMap(grid.model)
    const placed = placeFrames(frames, plan.frames).map(bare)
    const model = buildReviewModel(placed)
    /* the overview takes in the app's card and every area's panel */
    if (model) model.box = union([plan.hub, ...plan.areas.map((a) => a.box)])
    view = { model, plan, placed, areas: plan.areas }
  }
  views[layout].set(frames, view)
  return view
}

/** the areas in the spec's order, each the box round its groups */
function areasOf(model: ReviewModel): MapArea[] {
  const out: (MapArea & { groups: ReviewGroup[] })[] = []
  for (const g of model.groups) {
    const last = out.at(-1)
    if (last && last.title === g.areaTitle && last.cluster === g.cluster) last.groups.push(g)
    else out.push({ title: g.areaTitle, cluster: g.cluster, groups: [g], box: g.box, tests: 0, accepted: 0 })
  }
  return out.map(({ groups, ...a }) => ({
    ...a,
    box: union(groups.map((g) => g.box)),
    tests: groups.reduce((n, g) => n + g.tests.length, 0),
    accepted: groups.reduce((n, g) => n + g.accepted, 0),
  }))
}

/** The open canvas's review, in the reviewer's layout, rebuilt when its frames change. */
export function useReviewView(): ReviewView | null {
  const frames = useStore((s) => s.canvas?.frames)
  const layout = useReviewLayout((s) => s.layout)
  return useMemo(() => (frames ? reviewView(frames, layout) : null), [frames, layout])
}

/** The open canvas's review model, rebuilt when its frames or the layout change. */
export function useReviewModel(): ReviewModel | null {
  return useReviewView()?.model ?? null
}
