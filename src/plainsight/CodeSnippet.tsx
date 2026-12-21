/* A response in the review sidebar, laid out as code: a caption with its path, then a card with a
   gutter of line numbers and the text, JSON coloured by token, the lines the step changed marked
   with a tint and a bar down the gutter. Long lines wrap, so nothing hides off the right edge. */
import { Fragment, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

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
  return (
    <figure className="grid gap-2">
      <figcaption className="flex min-w-0 items-baseline gap-2 text-[12px]">
        <span aria-hidden className="font-mono text-[11px] font-semibold text-ps-secondary">
          {json ? '{ }' : '< >'}
        </span>
        <span className="font-semibold text-ps-secondary">{label}</span>
        {path && <span className="min-w-0 truncate font-mono text-[11.5px] text-ps-body">{path}</span>}
      </figcaption>
      <div className="max-h-[420px] overflow-auto overscroll-contain rounded-[10px] border border-ps-border bg-ps-surface py-2 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div
          role="table"
          aria-label={label}
          className="grid grid-cols-[auto_minmax(0,1fr)] font-mono text-[12px] leading-[20px] text-ps-text"
        >
          {lines.map((line, i) => {
            const n = i + 1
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
      {changed.size > 0 && (
        <p className="text-[12px] leading-[18px] text-ps-secondary">
          Marked: {changed.size === 1 ? 'the line' : `the ${changed.size} lines`} the step changed.
        </p>
      )}
    </figure>
  )
}
