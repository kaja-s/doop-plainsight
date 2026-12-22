# plainsight review mode

A canvas in review mode holds a web app's tests, not a design: plainsight's `scripts/push_doop.mjs` lays out
per area a grid of blocks, one per functionality (a group), each holding its tests as rows, a frame per test
with its name and the real before → action → after HTML of the app (or a longer row of states). An engineer reads each test and accepts or flags it. Every
element of the mode answers one question: does it help the engineer understand the built software? What
does not is hidden.

## The flag

- `Canvas.reviewMode` (`canvases.review_mode`, default false), set with the MCP tool `update_canvas`
  (`review_mode: true | false`) and sent to open editors as `canvas:review-mode`. push_doop turns it on for
  the canvases it creates.
- `reviewActive(state)` (`src/lib/store.ts`) is true for the open canvas in review mode. `?review=off` in the
  address shows that visit with the design tools.

## What review mode hides

- The top bar, the floating chrome (Layers, Inspector, element and page panels, the agents and comments
  panel with the Doop Agent, the side rail), the find bar, the ⌘K palette and the phone sheets
  (`src/pages/CanvasPage.tsx`).
- The tool rail, zoom pill, rulers, cursors, guides, comment pins and prototype overlays (`Stage.tsx`).
- Each frame's name, size badge, selection ring, hover ring, grips, context menu and double-click editing
  (`FrameView.tsx`, `FrameSurface.tsx`).
- Every edit: an editor's role reads as `view` (`roleOf`), and the canvas keyboard runs no command.

What stays: the frames rendering their HTML, and pan and zoom. Any press pans, frame or paper; a press that
does not move is a click, reported at its world point to the review sidebar (`src/plainsight/reviewClick.ts`).
The stage keeps room for the sidebar and the name tab (`src/plainsight/reviewLayout.ts`).

## Levels and the sidebar

One sidebar down the right edge (`ReviewSidebar.tsx`), flush to it in the window's chrome (see "The chrome and area tags"), 392px wide until the reviewer drags its left
edge (320px up to 800px or 65% of the window; arrow keys move it, a double click resets it, and
localStorage keeps it); fits and zooms keep clear of it at whatever width it has. ⌘S (Ctrl+S) hides it in place of
the browser's Save page, and the canvas card takes the window: the level in view refits to the new room, and a
"Show sidebar" button in the card's top-right corner (or ⌘S again) brings it back. Hidden is kept in localStorage;
the sidebar stays mounted while hidden, so a half-written flag note is still there. A test's screenshot in it shows the whole
laptop screen (16:10) as wide as the sidebar's text column, up to half the state's own size, so a wider
sidebar shows it bigger while the sidebar's own text keeps its size; an
API test's response shows as code (`CodeSnippet.tsx`), the lines its step changed marked: a window ten rows tall onto the whole response, opened two rows over the first changed line; a "⌃ N lines" or "⌄ N lines" pill on its top or bottom edge (on hover and keyboard focus) grows it to fifteen rows with a 300 ms glide and lets it scroll, and "Show less" puts it back; over the canvas only a tab in the top-left corner
(`ReviewTopBar.tsx`) with the project's name and the progress, "N of M
tests accepted" with a bar (as the room left of the sidebar narrows, measured against the tab's own width, the
bar goes, then the words "tests accepted", then the name is cut short, and last the count, so the name always
shows), and − and + in the bottom-left, under it (`ReviewZoom.tsx`: one ×1.25 step around the middle of the visible canvas, 180 ms easing out, at once
under reduced motion; the level follows, as after a hand zoom). The frames say what
they are in `<script type="application/json" id="plainsight-meta">`, which push_doop writes: their level
(app, area, group, test), group, test id and text. `reviewModel.ts` reads it into the app, its groups in order
and each group's tests, with the box around each; doop cannot nest frames, so a group's box is the one around
its frame and its tests.

The review is at one level at a time (`reviewFocus.ts`): the app, a group or a test. The breadcrumb, the
sidebar and a click on the canvas move the camera there (`requestFlyToBox`, a 400 ms ease-in-out glide fitted
to the box with padding, at no more than 100%: `REVIEW_FIT_MAX_ZOOM`), and a hand pan or zoom that settles moves
the level: a test when the zoom is near the test's fit (and past its group's, unless the test is the one in
focus), a group when it is over 0.6 of the group's, else the app. The level is measured against the same capped
fit the glide lands on, so a camera that lands on a level reads as that level, and a camera at a test's own fit
reads as the test even with none in focus (a reload on the only test of its group). A first visit opens on the
overview, fitted as Esc fits it; a link to a test or a group (`?frame=`, as doop's status notifications send)
opens on it, fitted as a click on it; a camera saved from the last visit (a reload, even mid-glide, or Back)
keeps its place, unless it shows none of the review as the current layout places it (a camera kept from the other layout), which opens on the overview; the level is read from it by the same rule (`enterReview`). The review draws only once
every frame's HTML is in: until then the canvas shows a plain light screen with three small cards lighting up in turn over "Loading the memento…" (still under reduced motion), never a
part-read review nor doop's design chrome, so there is nothing to click that the entry would undo. Whether a
canvas is a review is known only when it arrives, so the browser remembers the canvases it has seen in review
mode (`ReviewLoading.tsx`); one never opened there shows doop's loading until it arrives. The sidebar has no header of
its own: the way back up is the breadcrumbs beside the name tab (see "The way back") and, over a group or a
test, a "‹ All tests" or "‹ the group" link that goes up as Esc does; the sidebar's heading names the current level.

A click on the canvas (`clickAt`): from the app, into the group clicked; in a group, into the test row clicked,
or into another group; on empty canvas, or outside the test in focus, one level up. Esc goes one level up too.

The sidebar's body follows the level, and shows only what that level needs:

- App: the app's description and a card per group (by area) with its accepted/total count.
- Group: its title and description, "Accept all N" (the tests still to review; flagged ones stay flagged) and
  its tests with a status dot each.
- Test: its name and status, an "Expected result" thumbnail (the last state, its own HTML scaled down,
  without its scripts, and inert), the one-sentence description, Accept and Flag (a note field, "Review of the functionality", with Submit), Previous and Next. Accept
  and Submit go on to the next test, unless the reviewer has moved elsewhere while it saved, even away and
  back, or asked for another move. While a test's save is on its way its buttons wait, wherever the reviewer
  went meanwhile, so a second press or ⌘Enter twice sends nothing more. A save refused because the test
  changed meanwhile counts as done when the change already put the test where it was going (Move back in two
  tabs at once). An accepted or
  flagged test has "Move back to review", which undoes the decision and stays on the test; a flag's note
  goes with it. A note reads "Your flag" when it is the reviewer's own, else "Flag from" its author. In the
  note field Esc cancels (not a level up) and ⌘/Ctrl+Enter submits. "+ Read the test", a dropdown closed at first (a minus once open), holds the
  test's text word for word from its .plain file, its last step, and where the file is (`reviewActions.ts`,
  `reviewStates.ts`, `reviewText.tsx`).

A move made in the sidebar (a group or test row, a crumb, Accept, Submit, Move back, Esc) puts the keyboard
on the new level's heading (Previous and Next keep it on their own button); a move on the canvas leaves it
where it is, and so does an Esc that changes nothing (at the overview). When a save takes away the button that
holds the keyboard (Accept all, Move back once another tab has moved the test back), the keyboard goes to the
heading. A save that fails says why in plain words under the buttons (`reviewActions.ts` turns the
server's answers into sentences); the next move, the connection coming back, or the test's status changing
clears it. Long words in notes and titles wrap; the sidebar never scrolls sideways.

## The canvas by level

The canvas stays visual: blocks, test rows, states and status badges, with no descriptions, spec text or
controls (`ReviewCanvas.tsx`). Only test frames show; the app, area and group frames stay for doop's design
view, and review mode draws the rest itself. Under the frames, in world space, a block per group (`ReviewBlocks`);
over them, in screen pixels, each block's card and what a click goes to (`ReviewMarks`). The card is laid out
in screen pixels so it reads the same at any zoom: the block's title (up to two lines) and accepted/total, then,
until its tests show, a placeholder per test filling the block's width, with the test's badge in its corner.
Zoomed out (a card under 200px wide, a container query) the title keeps its size on a tab, cut short with an
ellipsis, and a badge in a short placeholder shrinks, then goes. The ground is dotted, as a whiteboard is (`ReviewDots.tsx`): the dots are held to the world, 24 to 48px apart on
screen at any zoom, a finer grid fading in as they spread, so a zoom never pops. A block is sized to its tests: round them, 32px of padding, with a band over them for the title that grows with the group (`groupHead`), so the title never lands on a test at the zoom that fits the group. A test has no card of its own: review mode draws a copy of its HTML with the white card and its border taken out (`reviewView`), and no white underlay (`FrameSurface`), so its states sit straight on the block. Blocks cast a soft shadow,
the same on screen at any zoom (`LIFT`); corners are 8px on screen, or less once the block is small on screen (48 world px for a block, 96 for an area panel). Each frame's opacity comes from `useReviewLooks`, faded over 400 ms with the camera:

- App: no test frames, only the blocks and their cards.
- Group: that group's tests at full strength, its block selected (its cluster's deeper tint, a 1px ink border); the other
  groups dimmed.
- Test: that test's HTML, a 1px ink border round it, the camera centred on it; its neighbours dimmed. No frame
  is live: every frame is `inert` (`FrameView`), so a wheel, pinch or drag over the test moves the camera, and
  the keyboard goes from the zoom buttons to the sidebar.

Once its group is open, a test's badge sits in its card's top-right corner (it cross-fades from the placeholder's): a green check when accepted, a red flag when flagged,
nothing to review. What a click goes to is lit on hover, with a pointer cursor.

## Grid and map

Two layouts, switched under Map | Grid beside the zoom buttons (`ReviewZoom`, kept in localStorage
`plainsight:review-layout`; the map until the reviewer picks the grid); a switch flies to the overview.

- Grid (`planGrid`): the areas in the spec's order, wrapped into rows to a screen's shape; in each area its
  groups side by side in the area's tint, wrapped the same way; in each group its tests in rows. Not
  push_doop's columns, which run many screens tall.
- Map (`reviewMap.ts`): the app in the middle, each area round it as a panel in its tint, a thin line (1.25px on
  screen, in the area's ink) from the app's card to each panel. An area's groups sit in its
  panel in rows, each a near-white box with the area's edge, its tests on it in rows; both are packed
  about half as wide again as tall, a laptop screen's shape. Review mode zooms out to 0.02 (doop's own
  floor is 0.08), so a big map fits. Areas are placed as a sunflower
  (the first closest to the app, each 137.5° on from the last), then pushed apart until none overlap. The
  app's card is sized to the map, so it reads like an area from the overview, not bigger. From the overview
  every test shows on its group, and each area's name is on a tag above its panel (screen px; where two tags
  would overlap, the bigger area's stays; the grid shows the same tags over each area's groups). A click on an area, its panel or its tag, flies to the
  whole area (`goArea`, the level stays the app's); once the camera is there, a click on a group opens it. The app's card in the middle zooms in the same way.

Nothing moves a frame for good. `reviewView` works the map out from the frames as they are, and FrameStack and
the review model read the placed copies while review mode is on; every frame is inert there, so nothing can
write the borrowed places back (`useFrameDocument` lets review mode's copies through for the same reason).

## The way back

Once a group or test is in focus, breadcrumbs sit beside the name tab (`ReviewTopBar`): All tests › group ›
test. Each level above the one in focus is a button that flies back to it.

## Colours

A light version of ∗codeplain's system (the website playground's `src/design-system/codeplain/`), as tokens in
`src/plainsight/theme.css` (`bg-ps-surface`, `text-ps-secondary`, …); review components name no colour of their
own. Neutral greys and ink type (#1A1A1A); codeplain yellow (#E0FF6E, ink type, a deeper yellow hairline) on the
one filled action of a view (Accept all, Submit), except a test's Accept, which takes its status's green;
codeplain blue (#0A1FD4) on focus rings; a near-white grey (#F2F2F2) on hovers. Each area of the spec is a
cluster with its own tint (reviewClusters.ts, theme.css `--color-ps-<hue>-*`): twelve hues at one OKLCH
lightness, each a fill (the block at rest), a selected fill, an edge and an ink (the swatch beside the
area's heading in the sidebar). The areas take them in order from blue, five hues apart, with rose and
moss (nearest the flagged red and the accepted green) last.
Accepted is a dark green (#134B30: Accept, the check badge, the dot) and a light green (#BAE7CC under dark
green type: a done count, the all-accepted message): codeplain's green dark and green light with their grey
taken out, never ∗∗∗plain's fluorescent brand green. The frames
take the same greys from the canvas's tokens, which push_doop sets, with the page background. Review mode is
light whatever doop's theme is: `CanvasPage` pins the light theme while a review canvas is open (`pinTheme` in
`src/lib/theme.ts`), and lets go when it closes.

## Statuses and notes

A flag, once submitted, stays on its test for 1.8 s, its note shown and "Flagged. Moving to the next test…"
read out, before the sidebar moves on; Accept moves on at once. A test from a ***plain file's
`***acceptance tests***` carries an "Acceptance test" tag (frames pushed earlier said "Unexpected use";
review mode shows them with the new name).

The overview and each group show a tally at the top of the sidebar: how many tests are to review, accepted
and flagged. In the overview, a group with flagged tests shows a red dot and how many are flagged before its count.

Three statuses, read from doop's own approval record (`shared/reviewStatus.ts`), so a personal canvas with
the default statuses needs no workspace:

- **To review**: the first review status (push_doop puts each new test there), or any other status that is
  neither of the two below.
- **Accepted**: a sign-off (approved or done), with who accepted which version.
- **Flagged**: a review status with the reviewer's note, `FrameApproval.note` (at most 2000 characters).
  `PUT /api/frames/:id/approval` takes `note` with a review status; the note goes with the frame's
  approval record, and get_canvas shows it to agents. A canvas kept in a canvas actor refuses notes for now.

A design change (HTML or size) reopens both: an accepted frame goes back to review as every sign-off does
(`reopenedRecord`), and a flagged one keeps its note with `reopened: true` and reads To review again
(`approvalAfterDesignChange`, shared/frameFields.ts), its note under "You flagged an earlier version of this test". plainsight's `plainsight.py notes` reads the notes
from get_canvas.

### Step lines and map titles

Each state's screen has a visible 1px edge (`#c6c6c6`, `SHOT_EDGE` in `bare()`), so a white page doesn't melt into the white test card.

A test's step is one line the whole width from the screen before to the screen after, level with their
middles, its words centred above it and an arrowhead touching the next screen. push_doop draws it so, and review mode restyles frames pushed
before (`STEP_LINE` in `reviewModel.ts`). On the map a group's title and count are drawn in world px in
the band over its tests (`MapGroupTitle`, 40% of `groupHead`), so they shrink with the tests, never hide
and never run onto them. The app's card on the map names the project and its description, without a count.

### Wording

Review mode uses test-engineering words. A test's two screens are "Initial state" and "Expected result"
(frames pushed with "Before" and "After" are read that way too, in `bare`), the step between them is the
"Action under test" (a step with no label of its own is "Next step"), and a response's diff reads "N lines
changed by the last step". A test whose snapshots predate its text says "Snapshots are older than the latest
test change. Re-run the snapshots." (`STALE`). Save errors name what failed and what to do.

### The chrome and area tags

As in the Dia browser, the window is tinted chrome (`ps-chrome`) and the canvas is the one raised card in it:
`ReviewChrome` paints the chrome over the stage round a 12px-cornered hole 8px (`CHROME`) in from the window's
top, bottom and left and running to the sidebar, never in the pointer's way; the stage's insets keep fits in the
card, and the name tab and zoom buttons sit 8px further in. The sidebar has no card of its own: it is the chrome,
flush to the right edge, with a grip on its left edge (on hover) to drag its width. Its rows are quiet text on the
chrome (a soft white under the pointer): area names small and grey in sentence case with the area's dot, a group's
row its area's tint, its title, a red dot and how many are flagged, and accepted of all; a test's row its status
dot, title and status. The tally is three soft white tiles, on the same left edge as the text and the rows' text (as is the test's white card). On a test, the rows of the test before and after sit
round its own (a white pill), and the test itself, from its title to "Read the test", is a white card. On the
overview every area has its tag (a button that flies to the area, as its heading in the sidebar does): a tag reaches at most to the next one along its row and cuts its name
short past that (the whole name is its tooltip), and the grid lays a narrow area out at least as wide
as the middle area, so its tag has room at the zoom that fits the grid.
