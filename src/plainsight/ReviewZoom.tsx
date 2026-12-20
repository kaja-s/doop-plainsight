/* plainsight review mode: − and + in the canvas's bottom-left corner, under the name tab. Each
   click is one zoom step around the middle of the canvas that shows (zoomBy); the level follows
   the camera, as after a hand zoom. */
import { MinusIcon, PlusIcon } from '@/components/ui/icons'
import { useCamera } from '../lib/camera'
import { cn } from '@/lib/utils'
import { atZoomLimit, zoomBy } from './reviewFocus'
import { FLOATING } from './reviewLayout'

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
    <div role="group" aria-label="Zoom" className={cn('absolute bottom-4 left-3 z-40 flex rounded-[8px]', FLOATING)}>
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
  )
}
