/* plainsight review mode: a dot grid on the canvas's ground, under the blocks and the frames, held to
   the world so it pans and zooms with it, as on a whiteboard. On screen the dots stay 24 to 48px
   apart: past either end the grid doubles or halves, and the grid at half the spacing fades in as
   the dots spread, so a zoom never pops. Written from the camera without React, as the pixel grid is:
   a pan moves each layer by a transform of less than one spacing; only a zoom repaints. */
import { useLayoutEffect, useRef } from 'react'
import { useCamera, type Viewport } from '../lib/camera'

/** world px between dots at 100% */
const WORLD_SPACING = 24
/** the closest the dots come on screen; the farthest is twice this */
const MIN_SPACING = 24

/** a layer of dots `spacing` apart, one of them on the world's origin, which is at (x, y) on screen */
function place(el: HTMLElement | null, spacing: number, x: number, y: number) {
  if (!el) return
  const size = `${spacing}px ${spacing}px`
  if (el.style.backgroundSize !== size) el.style.backgroundSize = size
  // each tile's dot is in its middle; the layer starts up to one spacing above and left of the stage
  const offset = (v: number) => ((((v - spacing / 2) % spacing) + spacing) % spacing) - spacing
  el.style.transform = `translate(${offset(x)}px, ${offset(y)}px)`
}

export function ReviewDots() {
  const coarse = useRef<HTMLDivElement>(null)
  const fine = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    function apply({ x, y, zoom }: Viewport) {
      if (!(zoom > 0)) return
      let spacing = WORLD_SPACING * zoom
      while (spacing < MIN_SPACING) spacing *= 2
      while (spacing >= 2 * MIN_SPACING) spacing /= 2
      place(coarse.current, spacing, x, y)
      place(fine.current, spacing / 2, x, y)
      // none at 24px apart, all of them as the coarse grid reaches 48px (and becomes the next one)
      if (fine.current) fine.current.style.opacity = String(Math.log2(spacing / MIN_SPACING))
    }
    apply(useCamera.getState().viewport)
    return useCamera.subscribe((s) => apply(s.viewport))
  }, [])
  const layer =
    'pointer-events-none absolute left-0 top-0 h-[calc(100%+96px)] w-[calc(100%+96px)] will-change-transform bg-[radial-gradient(circle,var(--color-ps-dot)_1px,transparent_1.5px)]'
  return (
    <>
      <div aria-hidden className={layer} ref={coarse} />
      <div aria-hidden className={layer} ref={fine} />
    </>
  )
}
