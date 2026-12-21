/* A response in the review sidebar, laid out as code: a caption with its path, then a card with a
   gutter of line numbers and the text, JSON coloured by token, the lines the step changed marked
   with a tint and a bar down the gutter. Long lines wrap, so nothing hides off the right edge.
   The card is a window SHOWN rows tall onto the whole response, opened at the first changed line (two
   rows of context above it). A pill on its top or bottom edge, shown on hover or focus, names the lines
   out of view on that side; either one grows the window to OPEN rows, with a glide, and lets it scroll
   (the top one also scrolls up a little, so lines above come into view). "Show less" puts it back. */
import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** a row of code, px (leading-[20px]) */
const ROW = 20
/** the card's padding above and below the rows, px (py-2) */
const PAD = 8
/** rows the card shows at first, and once opened */
const SHOWN = 10
const OPEN = 15
/** rows of context kept over the first changed line */
const LEAD = 2
/** the window's glide: a panel-size move, eased out */
const GLIDE = 'height 300ms cubic-bezier(0.2, 0, 0, 1)'

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const TOKEN = /("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g

/** a JSON line in coloured spans: keys, strings, and numbers with true, false and null */
function jsonLine(line: string): ReactNode {
  const out: ReactNode[] = []
  let at = 0
  for (const m of line.matchAll(TOKEN)) {
    if (m.index! > at) out.push(line.slice(at, m.index))
    const [all, str, colon, word, num] = m
    if (str && colon)
      out.push(
        <span key={m.index} className="text-ps-violet-ink">
          {str}
        </span>,
        colon,
      )
    else if (str)
      out.push(
        <span key={m.index} className="text-ps-teal-ink">
          {str}
        </span>,
      )
    else
      out.push(
        <span key={m.index} className="text-ps-coral-ink">
          {word ?? num}
        </span>,
      )
    at = m.index! + all.length
  }
  if (at < line.length) out.push(line.slice(at))
  return out
}

export function CodeSnippet({
  label,
  path,
  text,
  json,
  changed,
}: {
  label: string
  path: string
  text: string
  json: boolean
  changed: Set<number>
}) {
  const lines = text.split('\n')
  const first = Math.min(...[...changed].filter((n) => n >= 1 && n <= lines.length))
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  /* the rows' height, and the lines out of view above and below, measured (long lines wrap) */
  const [tall, setTall] = useState(0)
  const [out, setOut] = useState({ above: 0, below: 0 })

  /* where the window opens: two rows over the first changed line */
  const anchor = () => {
    const row = content.current?.querySelector<HTMLElement>(`[data-line="${first}"]`)
    return row ? Math.max(0, row.offsetTop - LEAD * ROW) : 0
  }
  function count() {
    const el = scroller.current
    const body = content.current
    if (!el || !body) return
    const top = el.scrollTop
    const bottom = top + el.clientHeight - 2 * PAD
    let above = 0
    let below = 0
    for (const row of body.querySelectorAll<HTMLElement>('[data-line]')) {
      if (row.offsetTop + row.offsetHeight <= top + 1) above++
      else if (row.offsetTop >= bottom - 1) below++
    }
    setOut((o) => (o.above === above && o.below === below ? o : { above, below }))
  }
  useLayoutEffect(() => {
    const body = content.current
    const el = scroller.current
    if (!body || !el) return
    const measure = () => {
      setTall(body.offsetHeight)
      count()
    }
    if (Number.isFinite(first)) el.scrollTop = anchor()
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(body)
    return () => observer.disconnect()
    // the response and its marks are fixed for the card's life (the sidebar keys it by test)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const height = Math.min(tall, (open ? OPEN : SHOWN) * ROW) + 2 * PAD
  const fits = tall <= SHOWN * ROW
  function grow(where: 'above' | 'below') {
    setOpen(true)
    if (where === 'above')
      scroller.current?.scrollBy({ top: -(OPEN - SHOWN) * ROW, behavior: reduced() ? 'auto' : 'smooth' })
  }
  function shrink() {
    setOpen(false)
    scroller.current?.scrollTo({ top: Number.isFinite(first) ? anchor() : 0, behavior: reduced() ? 'auto' : 'smooth' })
  }

  return (
    <figure className="grid gap-2">
      <figcaption className="flex min-w-0 items-baseline gap-2 text-[12px]">
        <span aria-hidden className="font-mono text-[11px] font-semibold text-ps-secondary">
          {json ? '{ }' : '< >'}
        </span>
        <span className="font-semibold text-ps-secondary">{label}</span>
        {path && <span className="min-w-0 truncate font-mono text-[11.5px] text-ps-body">{path}</span>}
      </figcaption>
      <div className="group/code relative">
        {!open && out.above > 0 && <More label={lines_(out.above)} where="above" onClick={() => grow('above')} />}
        {!open && out.below > 0 && <More label={lines_(out.below)} where="below" onClick={() => grow('below')} />}
        {open && !fits && <More label="Show less" where="below" up onClick={shrink} />}
        <div
          ref={scroller}
          onScroll={count}
          className={cn(
            'overscroll-contain rounded-[10px] border border-ps-border bg-ps-surface py-2 shadow-[0_1px_2px_rgba(0,0,0,0.04)]',
            open ? 'overflow-y-auto' : 'overflow-hidden',
          )}
          style={{ height: tall ? height : undefined, transition: reduced() ? undefined : GLIDE }}
        >
          <div
            ref={content}
            role="table"
            aria-label={label}
            className="relative grid grid-cols-[auto_minmax(0,1fr)] font-mono text-[12px] leading-[20px] text-ps-text"
          >
            {lines.map((line, i) => {
              const n = i + 1
              const mark = changed.has(n)
              return (
                <Fragment key={n}>
                  <span
                    role="rowheader"
                    data-line={n}
                    className={cn(
                      'border-s-2 ps-2.5 pe-3 text-end text-ps-control tabular-nums select-none',
                      mark ? 'border-ps-accent-edge bg-ps-accent/25 text-ps-secondary' : 'border-transparent',
                    )}
                  >
                    {n}
                  </span>
                  <span role="cell" className={cn('pe-3 break-all whitespace-pre-wrap', mark && 'bg-ps-accent/25')}>
                    {json ? jsonLine(line) : line}
                    {line === '' && ' '}
                  </span>
                </Fragment>
              )
            })}
          </div>
        </div>
      </div>
      {changed.size > 0 && (
        <p className="text-[12px] leading-[18px] text-ps-secondary">
          {changed.size === 1 ? '1 line changed' : `${changed.size} lines changed`} by the last step
        </p>
      )}
    </figure>
  )
}

const lines_ = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`

/** "⌃ 70 lines" on the card's top edge, "⌄ 76 lines" on its bottom: opens the hidden lines on that side.
 *  Shown on hover (and always without a hover-capable pointer) and on keyboard focus. */
function More({
  label,
  where,
  up,
  onClick,
}: {
  label: string
  where: 'above' | 'below'
  /** the arrow points up whatever the edge ("Show less") */
  up?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={up ? label : `Show ${label} ${where}`}
      className={cn(
        'absolute start-1/2 z-10 flex h-6 -translate-x-1/2 items-center gap-1 rounded-full border border-ps-border bg-ps-surface px-2.5 text-[12px] font-medium text-ps-secondary tabular-nums shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-[opacity,background-color,color,scale] duration-[120ms] before:absolute before:-inset-2 hover:bg-ps-soft hover:text-ps-text active:scale-[0.96] focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ps-focus [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/code:opacity-100',
        where === 'above' ? 'top-0 -translate-y-1/2' : 'bottom-0 translate-y-1/2',
      )}
    >
      <svg
        width="10"
        height="10"
        viewBox="0 0 10 10"
        aria-hidden
        className={where === 'below' && !up ? 'rotate-180' : undefined}
      >
        <path
          d="M2 6.5 5 3.5l3 3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {label}
    </button>
  )
}
