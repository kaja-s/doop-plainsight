import { approvalCategory, isApproved } from './frameStatuses.ts'
import type { FrameApproval } from './types.ts'

/**
 * plainsight review: the three statuses a test frame has on a canvas in review mode, read from
 * doop's own approval record (shared/frameStatuses.ts), so they work on any canvas, personal or
 * in a workspace, with its default statuses:
 *
 * - To review: any status that is neither of the two below (the first review status, where
 *   plainsight puts new tests, or a draft)
 * - Accepted: signed off (approved or done): who accepted it and the version they saw
 * - Flagged: a review status with the reviewer's note (`FrameApproval.note`)
 *
 * A design change reopens both: an accepted frame goes back to review as every sign-off does, and
 * a flagged one keeps its note but reads To review again, since what was flagged has changed.
 */
export type ReviewStatus = 'to-review' | 'accepted' | 'flagged'

export const MAX_REVIEW_NOTE = 2000

/** Flagged: a review status with a note, and no design change since. */
export function isFlagged(approval: FrameApproval | null | undefined): boolean {
  return !!approval?.note && approvalCategory(approval) === 'review' && !approval.reopened
}

export function reviewStatusOf(approval: FrameApproval | null | undefined): ReviewStatus {
  if (isApproved(approval)) return 'accepted'
  return isFlagged(approval) ? 'flagged' : 'to-review'
}

/** A reviewer's note as sent: trimmed, or what is wrong with it. */
export function parseReviewNote(raw: unknown): string | { error: string } {
  if (typeof raw !== 'string') return { error: 'note must be text' }
  const note = raw.trim()
  if (!note) return { error: 'a flag needs a note' }
  if (note.length > MAX_REVIEW_NOTE) return { error: `a note is at most ${MAX_REVIEW_NOTE} characters` }
  return note
}
