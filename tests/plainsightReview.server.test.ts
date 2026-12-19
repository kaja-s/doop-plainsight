import { afterAll, beforeAll, expect, it } from 'vitest'
import { Client as McpClient } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { reviewStatusOf } from '../shared/reviewStatus'
import type { Canvas, Frame } from '../shared/types'
import { Client, startServer, type Server } from './harness.ts'

/* plainsight review mode's statuses (shared/reviewStatus.ts): To review, Accepted and Flagged on
   doop's approval record, the flag's note kept with the frame, and both reopened by a design change */

let server: Server
let owner: Client
let agent: McpClient

beforeAll(async () => {
  server = await startServer()
  owner = await new Client(server).signUp('plainsight-review@test.dev', 'Reviewer')
  const { secret } = await (await owner.post('/api/agent-keys', { name: 'plainsight' })).json()
  agent = new McpClient({ name: 'plainsight-review-test', version: '1.0.0' })
  await agent.connect(
    new StreamableHTTPClientTransport(new URL('/mcp', server.base), {
      requestInit: { headers: { Authorization: `Bearer ${secret}` } },
    }),
  )
}, 60_000)

afterAll(async () => {
  await agent?.close()
  await server?.stop()
})

async function create() {
  const canvas: Canvas = await (await owner.post('/api/canvases', { name: 'Task List App · plainsight' })).json()
  const frame: Frame = await (
    await owner.post(`/api/canvases/${canvas.id}/frames`, { name: 'Add a task', html: '<h1>Before → after</h1>' })
  ).json()
  return { canvas, frame }
}

function setStatus(frame: Frame, statusId: string, note?: string) {
  return owner.req(`/api/frames/${frame.id}/approval`, {
    method: 'PUT',
    body: JSON.stringify({ statusId, expectedUpdatedAt: frame.updatedAt, ...(note === undefined ? {} : { note }) }),
  })
}

async function read(frame: Frame): Promise<Frame> {
  const canvas: Canvas = await (await owner.get(`/api/canvases/${frame.canvasId}`)).json()
  return canvas.frames.find((f) => f.id === frame.id)!
}

it('flags a frame with a note, keeps the note through a design change and reads To review again', async () => {
  const { frame } = await create()
  expect(reviewStatusOf(frame.approval)).toBe('to-review')
  const response = await setStatus(frame, 'review', '  The date shows in US order.  ')
  expect(response.status, await response.clone().text()).toBe(200)
  const flagged: Frame = await response.json()
  expect(flagged.approval).toMatchObject({ category: 'review', note: 'The date shows in US order.' })
  expect(reviewStatusOf(flagged.approval)).toBe('flagged')

  /* agents read the note with the frame's status */
  const result = await agent.callTool({ name: 'get_canvas', arguments: { canvas_id: frame.canvasId } })
  const text = (result.content as { type: string; text?: string }[]).find((c) => c.type === 'text')!.text!
  expect(text).toContain('The date shows in US order.')

  await owner.patch(`/api/frames/${frame.id}`, { html: '<h1>Fixed</h1>' })
  const changed = await read(frame)
  expect(changed.approval).toMatchObject({ note: 'The date shows in US order.', reopened: true })
  expect(reviewStatusOf(changed.approval)).toBe('to-review')
})

it('accepts a frame, clears its flag, and sends it back to review when its HTML changes', async () => {
  const { frame } = await create()
  const flagged: Frame = await (await setStatus(frame, 'review', 'Wrong label')).json()
  const accepted: Frame = await (await setStatus(flagged, 'approved')).json()
  expect(reviewStatusOf(accepted.approval)).toBe('accepted')
  expect(accepted.approval?.note).toBeUndefined()

  await owner.patch(`/api/frames/${frame.id}`, { html: '<h1>Changed</h1>' })
  expect(reviewStatusOf((await read(frame)).approval)).toBe('to-review')
})

it('moves a flagged frame back to To review, dropping the note', async () => {
  const { frame } = await create()
  const flagged: Frame = await (await setStatus(frame, 'review', 'Wrong label')).json()
  const cleared: Frame = await (await setStatus(flagged, 'review')).json()
  expect(reviewStatusOf(cleared.approval)).toBe('to-review')
  expect(cleared.approval?.note).toBeUndefined()
})

it('refuses an empty note, and a note on a status that is not a review', async () => {
  const { frame } = await create()
  expect((await setStatus(frame, 'review', '   ')).status).toBe(400)
  expect((await setStatus(frame, 'approved', 'Looks good')).status).toBe(400)
  expect((await read(frame)).approval ?? null).toBeNull()
})
