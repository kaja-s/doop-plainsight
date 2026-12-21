/* plainsight review mode: − and + in the canvas's bottom-left corner, under the name tab. Each
   click is one zoom step around the middle of the canvas that shows (zoomBy); the level follows
   the camera, as after a hand zoom. */
import { MinusIcon, PlusIcon } from '@/components/ui/icons'
import { useCamera } from '../lib/camera'
import { cn } from '@/lib/utils'
import { useEffect, useRef } from 'react'
import { atZoomLimit, goApp, zoomBy } from './reviewFocus'
import { FLOATING } from './reviewLayout'
import { setReviewLayout, useReviewLayout, type ReviewLayout } from './reviewMap'
import { useReviewModel } from './reviewModel'

/* 36px squares; the pointer reaches 2px past their outer edges (a 40px hit area) and never into
   the other button. Each rounds its own outer corners, so the group needs no clipping and a focus
   ring shows whole. */
const zoomButton =
  'relative grid size-9 place-items-center first:rounded-s-[7px] last:rounded-e-[7px] text-ps-text transition-[background-color] duration-[120ms] before:absolute before:-inset-y-0.5 enabled:hover:bg-ps-soft enabled:active:bg-ps-track focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-focus disabled:cursor-default disabled:text-ps-control'

export function ReviewZoom() {
  /* booleans, so a pan or zoom re-renders this only when a limit is reached or left */
  const atMin = useCamera((s) => atZoomLimit(s.viewport.zoom, -1))
  const atMax = useCamera((s) => atZoomLimit(s.viewport.zoom, 1))
  return (
    <div className="absolute bottom-6 left-5 z-40 flex gap-2">
      <div role="group" aria-label="Zoom" className={cn('flex rounded-[8px]', FLOATING)}>
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          className={cn(zoomButton, 'before:-start-0.5 before:end-0')}
          disabled={atMin}
          onClick={() => zoomBy(-1)}
        >
          <MinusIcon size={16} />
        </button>
        <span aria-hidden className="w-px self-stretch bg-ps-border" />
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          className={cn(zoomButton, 'before:start-0 before:-end-0.5')}
          disabled={atMax}
          onClick={() => zoomBy(1)}
        >
          <PlusIcon size={16} />
        </button>
      </div>
      <LayoutSwitch />
    </div>
  )
}

/* the map first: it is the default */
const LAYOUTS: { value: ReviewLayout; label: string; hint: string }[] = [
  { value: 'map', label: 'Map', hint: 'Areas around the project' },
  { value: 'grid', label: 'Grid', hint: 'Functionalities in rows, by area' },
]

/** Map or Grid: how review mode lays the canvas out (reviewMap). A switch flies to the overview. */
function LayoutSwitch() {
  const layout = useReviewLayout((s) => s.layout)
  const model = useReviewModel()
  const shown = useRef(layout)
  useEffect(() => {
    if (shown.current === layout || !model) return
    shown.current = layout
    goApp(model)
  }, [layout, model])
  return (
    <div
      role="radiogroup"
      aria-label="Layout"
      className={cn('flex h-9 items-center gap-0.5 rounded-[8px] p-0.5', FLOATING)}
    >
      {LAYOUTS.map((l) => (
        <button
          key={l.value}
          type="button"
          role="radio"
          aria-checked={layout === l.value}
          title={l.hint}
          className={cn(
            /* 2px in from the group's 8px corners: 6px. 32px tall; the pointer reaches 4px past top and
               bottom (40px) */
            'relative h-full rounded-[6px] px-3 text-[13px] leading-5 font-medium transition-[background-color,color,scale] duration-[120ms] before:absolute before:inset-x-0 before:-inset-y-1 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-focus',
            layout === l.value ? 'bg-ps-track text-ps-text' : 'text-ps-secondary hover:bg-ps-soft hover:text-ps-text',
          )}
          onClick={() => setReviewLayout(l.value)}
        >
          {l.label}
        </button>
      ))}
    </div>
  )
}
