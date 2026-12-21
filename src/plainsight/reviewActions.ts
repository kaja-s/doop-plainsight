/* plainsight review mode: accepting and flagging tests. Each is a status on the test's frame
   (shared/reviewStatus.ts): Accepted is the canvas's first approved status, To review and Flagged
   its first review status, Flagged with the reviewer's note. The server checks that the person
   may approve, and answers with the frame as it now is. Moving a test back to review sends no
   note, so a flagged test's note goes with its flag. */
import { DEFAULT_FRAME_STATUSES, findFrameStatus } from '../../shared/frameStatuses'
import { MAX_REVIEW_NOTE, reviewStatusOf } from '../../shared/reviewStatus'
import type { Frame } from '../../shared/types'
import { create } from 'zustand'
import { api, ApiError } from '../lib/api'
import { useStore } from '../lib/store'
import type { ReviewTest } from './reviewModel'

export type ReviewMove = { to: 'accepted' } | { to: 'flagged'; note: string } | { to: 'to-review' }

/** the test frames with a save on its way: their buttons wait, wherever the reviewer has gone meanwhile */
export const useSaving = create<{ frames: Record<string, true> }>(() => ({ frames: {} }))

const setSaving = (ids: string[], on: boolean) =>
  useSaving.setState((s) => {
    const frames = { ...s.frames }
    for (const id of ids)
      if (on) frames[id] = true
      else delete frames[id]
    return { frames }
  })

/** Move tests to a status, one frame after another; the error to show, or null. A test with a save
 *  on its way already is left to it (a second press, a ⌘Enter twice): it would only conflict. */
export async function moveTests(tests: ReviewTest[], move: ReviewMove): Promise<string | null> {
  const s = useStore.getState()
  const statuses = s.canvas?.frameStatuses ?? DEFAULT_FRAME_STATUSES
  const status = findFrameStatus(statuses, move.to === 'accepted' ? 'approved' : 'review')
  if (!status) return 'Can’t record a result: this canvas has no review statuses. Ask its owner to turn on review mode.'
  const saving = useSaving.getState().frames
  const ids = tests.map((t) => t.frameId).filter((id) => !saving[id])
  setSaving(ids, true)
  let failed: string | null = null
  try {
    for (const id of ids) {
      const frame = useStore.getState().canvas?.frames.find((f) => f.id === id)
      if (!frame) continue
      try {
        keepNewer(
          move.to === 'flagged'
            ? await api.setFrameStatus(frame.id, status.id, frame.updatedAt, move.note)
            : await api.setFrameStatus(frame.id, status.id, frame.updatedAt),
        )
      } catch (err) {
        /* the test changed meanwhile (another tab, another reviewer): if it is where this move
           would put it, the move is done */
        const now = err instanceof ApiError && err.status === 409 ? (err.body.frame as Frame | undefined) : undefined
        if (now) keepNewer(now)
        if (!(now && holds(now, move))) failed = failureMessage(err)
      }
    }
  } finally {
    setSaving(ids, false)
  }
  return failed
}

/** the frame as the server has it, unless a newer websocket update arrived first */
function keepNewer(frame: Frame) {
  const current = useStore.getState().canvas?.frames.find((f) => f.id === frame.id)
  if (current && current.updatedAt <= frame.updatedAt)
    useStore.getState().patchFrameLocal(frame.id, {
      approval: frame.approval,
      updatedAt: frame.updatedAt,
      updatedBy: frame.updatedBy,
    })
}

/** the frame is already where the move would put it */
export function holds(frame: Pick<Frame, 'approval'>, move: ReviewMove) {
  const status = reviewStatusOf(frame.approval)
  if (move.to === 'flagged') return status === 'flagged' && frame.approval?.note === move.note.trim()
  // moved back to review: without a note, as this move leaves it
  if (move.to === 'to-review') return status === 'to-review' && !frame.approval?.note
  return status === 'accepted'
}

/* the server's answers are written for agents ("note must be text", "not_approver"): the reviewer
   reads what happened and what to do instead */
function failureMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Couldn’t reach doop to save the review. Check your connection and try again.'
  const said = String(err.body.error ?? '')
  if (err.status === 403) return 'You can’t accept or flag tests on this canvas. Ask its owner to make you an approver.'
  if (err.status === 404) return 'This test is no longer on the canvas.'
  if (err.status === 409 && said.includes('canvas actor')) return 'Reviews can’t be saved on this canvas yet.'
  if (err.status === 409 && said.startsWith('Wait')) return 'This test is still being updated. Try again in a moment.'
  if (err.status === 409) return 'This test changed while you were reviewing it. Look at it again, then try once more.'
  if (err.status === 400 && said.includes('note')) return `Keep the review under ${MAX_REVIEW_NOTE} characters.`
  return 'Couldn’t save the result. Try again.'
}
