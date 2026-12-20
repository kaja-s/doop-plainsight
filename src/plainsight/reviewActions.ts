/* plainsight review mode: accepting and flagging tests. Each is a status on the test's frame
   (shared/reviewStatus.ts): Accepted is the canvas's first approved status, To review and Flagged
   its first review status, Flagged with the reviewer's note. The server checks that the person
   may approve, and answers with the frame as it now is. Moving a test back to review sends no
   note, so a flagged test's note goes with its flag. */
import { DEFAULT_FRAME_STATUSES, findFrameStatus } from '../../shared/frameStatuses'
import { MAX_REVIEW_NOTE } from '../../shared/reviewStatus'
import { api, ApiError } from '../lib/api'
import { useStore } from '../lib/store'
import type { ReviewTest } from './reviewModel'

export type ReviewMove = { to: 'accepted' } | { to: 'flagged'; note: string } | { to: 'to-review' }

/** Move tests to a status, one frame after another; the error to show, or null. */
export async function moveTests(tests: ReviewTest[], move: ReviewMove): Promise<string | null> {
  const s = useStore.getState()
  const statuses = s.canvas?.frameStatuses ?? DEFAULT_FRAME_STATUSES
  const status = findFrameStatus(statuses, move.to === 'accepted' ? 'approved' : 'review')
  if (!status) return 'This canvas has no status to move the test to.'
  let failed: string | null = null
  for (const test of tests) {
    const frame = useStore.getState().canvas?.frames.find((f) => f.id === test.frameId)
    if (!frame) continue
    try {
      const updated =
        move.to === 'flagged'
          ? await api.setFrameStatus(frame.id, status.id, frame.updatedAt, move.note)
          : await api.setFrameStatus(frame.id, status.id, frame.updatedAt)
      const current = useStore.getState().canvas?.frames.find((f) => f.id === frame.id)
      /* a newer websocket update may arrive before this answer: keep it */
      if (current && current.updatedAt <= updated.updatedAt)
        useStore.getState().patchFrameLocal(frame.id, {
          approval: updated.approval,
          updatedAt: updated.updatedAt,
          updatedBy: updated.updatedBy,
        })
    } catch (err) {
      failed = failureMessage(err)
    }
  }
  return failed
}

/* the server's answers are written for agents ("note must be text", "not_approver"): the reviewer
   reads what happened and what to do instead */
function failureMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Couldn’t reach doop to save the review. Check your connection and try again.'
  const said = String(err.body.error ?? '')
  if (err.status === 403) return 'You can’t accept or flag tests on this canvas. Ask its owner to make you an approver.'
  if (err.status === 404) return 'This test is no longer on the canvas.'
  if (err.status === 409 && said.includes('canvas actor')) return 'Flag notes can’t be saved on this canvas yet.'
  if (err.status === 409 && said.startsWith('Wait')) return 'This test is still being updated. Try again in a moment.'
  if (err.status === 409) return 'This test changed while you were reviewing it. Look at it again, then try once more.'
  if (err.status === 400 && said.includes('note'))
    return `The note couldn’t be saved. Say what is wrong in at most ${MAX_REVIEW_NOTE} characters.`
  return 'Couldn’t save the review. Please try again.'
}
