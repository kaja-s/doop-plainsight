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
