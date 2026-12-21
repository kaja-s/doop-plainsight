/* A test frame's states, read back out of its HTML: push_doop draws each as a <figure> with a
   caption and a sandboxed iframe holding the state's own HTML, in order (before, …, after). */

export interface StateShot {
  label: string
  html: string
  width: number
  height: number
}

const cache = new Map<string, StateShot[]>()

export function statesOf(html: string): StateShot[] {
  const hit = cache.get(html)
  if (hit) return hit
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const shots = [...doc.querySelectorAll('figure')].flatMap((figure) => {
    const iframe = figure.querySelector('iframe[srcdoc]') as HTMLIFrameElement | null
    if (!iframe) return []
    return [
      {
        label: figure.querySelector('figcaption')?.textContent?.trim() ?? '',
        html: iframe.getAttribute('srcdoc') ?? '',
        width: parseFloat(iframe.style.width) || 800,
        height: parseFloat(iframe.style.height) || 600,
      },
    ]
  })
  if (cache.size > 64) cache.clear()
  cache.set(html, shots)
  return shots
}

/** A state's HTML with nothing that would run: the thumbnail's sandbox would refuse each script and
 *  inline handler anyway, and say so in the console every time. Its look is the HTML and the CSS. */
export function withoutScripts(html: string) {
  return html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<[a-z][^>]*>/gi, (tag) => tag.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, ''))
}

/** A state that is a raw response rather than a page: the browser showing a JSON or text body (one
 *  <pre>, with Chrome's empty JSON-viewer box beside it), or push_doop's code card of one. Its text, pretty-printed when it is JSON,
 *  and the path it came from when the snapshot recorded one (`data-plainsight-path` on <html>). */
export interface ResponseShot {
  text: string
  json: boolean
  path: string
}

const responses = new Map<string, ResponseShot | null>()

export function responseOf(html: string): ResponseShot | null {
  if (responses.has(html)) return responses.get(html)!
  const doc = new DOMParser().parseFromString(html, 'text/html')
  /* push_doop draws a response as a code card, and keeps its text beside it */
  const kept = doc.getElementById('plainsight-response')?.textContent
  if (kept) {
    try {
      const shot = JSON.parse(kept) as ResponseShot
      responses.set(html, shot)
      return shot
    } catch {
      /* not ours: read the page as it is */
    }
  }
  const shown = [...doc.body.children].filter(
    (el) => !el.classList.contains('json-formatter-container') && el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE',
  )
  let shot: ResponseShot | null = null
  if (shown.length === 1 && shown[0]!.tagName === 'PRE') {
    const raw = shown[0]!.textContent ?? ''
    const path = doc.documentElement.getAttribute('data-plainsight-path') ?? ''
    try {
      shot = { text: JSON.stringify(JSON.parse(raw), null, 2), json: true, path }
    } catch {
      shot = { text: raw, json: false, path }
    }
  }
  if (responses.size > 64) responses.clear()
  responses.set(html, shot)
  return shot
}

/** the lines of `after` that `before` does not have, by line number from 1: what the step changed */
export function changedLines(before: string | undefined, after: string): Set<number> {
  const changed = new Set<number>()
  if (before === undefined) return changed
  const left = new Map<string, number>()
  for (const line of before.split('\n')) left.set(line, (left.get(line) ?? 0) + 1)
  after.split('\n').forEach((line, i) => {
    const n = left.get(line) ?? 0
    if (n > 0) left.set(line, n - 1)
    else changed.add(i + 1)
  })
  return changed
}
