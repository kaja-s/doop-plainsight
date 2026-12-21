/* the clusters: each area of the spec takes one of twelve tints (theme.css, --color-ps-<hue>-*),
   in the order the areas first appear. The hues go round the wheel five steps at a time from blue,
   so areas next to each other never get neighbouring hues, and rose and moss, the nearest to the
   flagged red and the accepted green, come last; past twelve areas they repeat. */
const HUES = ['rose', 'coral', 'amber', 'sand', 'olive', 'moss', 'teal', 'sky', 'blue', 'indigo', 'violet', 'orchid']
const STRIDE = 5
const START = 8

export interface ClusterColors {
  fill: string
  selected: string
  edge: string
  ink: string
}

export function clusterColors(index: number): ClusterColors {
  const hue = HUES[(START + index * STRIDE) % HUES.length]
  const v = (step: string) => `var(--color-ps-${hue}-${step})`
  return { fill: v('fill'), selected: v('selected'), edge: v('edge'), ink: v('ink') }
}

/** each area's cluster index, by first appearance; a group with no area is its own cluster */
export function clusterIndexes(groups: { id: string; areaTitle: string }[]) {
  const byArea = new Map<string, number>()
  const out = new Map<string, number>()
  for (const g of groups) {
    const key = g.areaTitle || `group:${g.id}`
    if (!byArea.has(key)) byArea.set(key, byArea.size)
    out.set(g.id, byArea.get(key)!)
  }
  return out
}
