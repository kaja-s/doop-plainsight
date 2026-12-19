/* plainsight review mode: accepting and flagging tests. Each is a status on the test's frame
   (shared/reviewStatus.ts): Accepted is the canvas's first approved status, To review and Flagged
   its first review status, Flagged with the reviewer's note. The server checks that the person
   may approve, and answers with the frame as it now is. */
import { DEFAULT_FRAME_STATUSES, findFrameStatus } from '../../shared/frameStatuses'
import { api, errorMessage } from '../lib/api'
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
      failed = errorMessage(err, 'Couldn’t save the review. Please try again.')
    }
  }
  return failed
}
