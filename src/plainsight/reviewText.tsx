/* The text of a ***plain spec as the sidebar shows it, word for word: a :Concept: reads as the
   concept's name, `code` as code. */
import { Fragment, type ReactNode } from 'react'

export function SpecText({ text }: { text: string }): ReactNode {
  return text.split(/(`[^`]+`|:[A-Za-z][\w-]*:)/g).map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 1)
      return (
        <code key={i} className="rounded-[4px] bg-[#EFE9E1] px-1 py-px font-mono text-[0.9em]">
          {part.slice(1, -1)}
        </code>
      )
    if (/^:[A-Za-z][\w-]*:$/.test(part))
      return (
        <span key={i} className="font-medium">
          {part.slice(1, -1)}
        </span>
      )
    return <Fragment key={i}>{part}</Fragment>
  })
}

/** Where a test's text lives: tests/<module>/<func-id>.plain, under `# <scenario-id>`. */
export function testSource(testId: string): { file: string; heading: string } | null {
  const [module, func, scenario] = testId.split(':')
  if (!module || !func || !scenario) return null
  return { file: `tests/${module}/${func}.plain`, heading: `# ${scenario}` }
}
