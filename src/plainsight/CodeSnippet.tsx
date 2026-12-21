/* A response in the review sidebar, laid out as code: a caption with its path, then a card with a
   gutter of line numbers and the text, JSON coloured by token, the lines the step changed marked
   with a tint and a bar down the gutter. Long lines wrap, so nothing hides off the right edge.
   Only the changed lines show, with CONTEXT lines round them (or the first FIRST lines when nothing
   changed); a pill on the card's top and bottom edge, shown on hover or focus, opens the rest of
   the response above or below. */
import { Fragment, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** lines kept round the changed ones */
const CONTEXT = 3
/** lines shown when the step changed none */
const FIRST = 12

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
  const marked = [...changed].filter((n) => n >= 1 && n <= lines.length)
  /* the lines shown, 1-based and inclusive */
  const [from, setFrom] = useState(() => (marked.length ? Math.max(1, Math.min(...marked) - CONTEXT) : 1))
  const [to, setTo] = useState(() =>
    marked.length ? Math.min(lines.length, Math.max(...marked) + CONTEXT) : Math.min(lines.length, FIRST),
  )
  const above = from - 1
  const below = lines.length - to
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
        {above > 0 && <More count={above} where="above" onClick={() => setFrom(1)} />}
        {below > 0 && <More count={below} where="below" onClick={() => setTo(lines.length)} />}
        <div className="max-h-[420px] overflow-auto overscroll-contain rounded-[10px] border border-ps-border bg-ps-surface py-2 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div
            role="table"
            aria-label={label}
            className="grid grid-cols-[auto_minmax(0,1fr)] font-mono text-[12px] leading-[20px] text-ps-text"
          >
            {lines.slice(from - 1, to).map((line, i) => {
              const n = from + i
              const mark = changed.has(n)
              return (
                <Fragment key={n}>
                  <span
                    role="rowheader"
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

/** "⌃ 70 lines" on the card's top edge, "⌄ 76 lines" on its bottom: opens the hidden lines on that side.
 *  Shown on hover (and always without a hover-capable pointer) and on keyboard focus. */
function More({ count, where, onClick }: { count: number; where: 'above' | 'below'; onClick: () => void }) {
  const label = `${count} ${count === 1 ? 'line' : 'lines'}`
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Show ${label} ${where}`}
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
        className={where === 'below' ? 'rotate-180' : undefined}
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
