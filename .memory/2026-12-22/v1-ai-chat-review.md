# V1 AI chat component review

Status: V1/V2 reviewed, then Michael approved all seven components for mock-only implementation. The project-note baseline was committed locally as `8ff8c77` before changing the UI.

| V1 component | Behavior observed | V2 mock recommendation |
| --- | --- | --- |
| `ThinkingBlock.tsx` | A compact expandable header renders when `AssistantMessage` has reasoning content. Active state opens and may shimmer. Completion switches to “Thought for …” when timing exists and collapses the body; a reader can reopen it. | Use a typed displayable reasoning summary, with mock active and completed states and an accessible chevron. Do not depend on private reasoning or provider-specific payloads. |
| `ThinkingIndicator.tsx` | Separate inline waiting indicator, displayed when the assistant is waiting rather than as a substitute for a Reasoning payload. | Keep it distinct from a Thinking block. Add a separate pending fixture only if needed; don't fabricate content for a model with no displayable summary. |
| `ToolInvocationBlock.tsx` | Same muted label and chevron pattern, optional running shimmer. Header reports the action; result is lazy-rendered when expanded. Plain output, Markdown, diffs, images, and approval cards are specialized paths in V1. | Build a single mock tool row first, with readable status labels and inert result content. Reuse V2 Markdown or `FileDiffPreview`; no action execution or approvals plumbing. |
| `ToolInvocationGroup.tsx` | “Exploring”/“Explored” summary groups activity with nested tool rows. Opens when active and collapses on completion. | Compose grouped tool rows using the same compact expandable pattern. Mock active and finished groups explicitly. |
| `AssistantMessage.tsx` | Orchestrates reasoning, answer, tool blocks and waiting indicator. Its grouping and runtime logic depend on V1 conversation/provider types. | Keep V2 message composition simple; preserve existing Markdown, diagrams and diff behaviors. Do not import V1 runtime orchestration. |

## Final scope from the call

Michael corrected the earlier runtime roadmap: first review a **UI-only** design, and implement only what he explicitly approves. The revised component spec was sent in chat. No chat code or live provider wiring was started.

1. Thinking Block: collapsible, V1-inspired presentation of a displayable reasoning summary, not private reasoning.
2. Loading Indicator: a separate quiet state before visible output, with reduced-motion support and no flicker on fast responses.
3. Streaming Reply: one stable growing message; completed Markdown, code and diagrams should not reset on each chunk. Preserve partial content on interruption.
4. Follow Scroll: follow while readers are near the bottom; preserve position when they scroll up; Jump to latest resumes following. Opening older tool details must not steal scroll position.
5. Tool Activity: share the Thinking disclosure style; group repetitive work and keep important failures visible.
6. Tool Results: show a human summary backed by relevant evidence, with expandable file excerpts, search matches, diffs, test output or failure details. Agent-facing structured data can be richer; don't dump it into the transcript or obscure partial results, errors, or side effects.

7. Approvals: simulate Manual, Approve for me, and Full access. For the latter two, the demo shows respectively a sample AI decision to ask on a folder delete and a run without prompts. Approval applies only to the mock display.

Approved Code Mode tools: Read file/folder, Search contents/names, Patch existing contents, Write new or replacement contents, and separate Delete file/folder. No test/shell tool in this slice. The existing mock reply now includes the waiting-to-streaming sequence, a completed Thinking disclosure, grouped read/search examples, a patch, a new file and a proposed folder deletion. Existing Markdown, diagrams and diffs stay in the reply. No real provider or tool execution.

## Activity and approval refinements

- V1 uses a disclosure titled "Worked for" after the activity ends. V2 now follows that pattern: the work stays open while active or awaiting approval, then collapses with its elapsed time. The reply stays outside the group. The initial V1 match used 10 px between top-level work blocks. Michael preferred the 6 px spacing of the three rows inside Explored, so Worked for, Thought, Explored, and change rows now share that gap. The 6 px group inset remains.
- The docked tray has even collapsed padding, equal-width Deny and Approve buttons, and full-row hover and Git-style M/A/D markers (tooltips later removed). The expanded heading matches a single-line file row; the header, rows, and footer have no internal dividers.
- No standalone approval status line. The mock stops before streaming the follow-up while an approval is pending, even past the normal completion time, and shows a Waiting for approval indicator until a decision. The mock uses Worked for as the only outer collapse point. Read, search, and change rows appear directly inside it, without a second group dropdown. Do not show an extra completed tool-count summary: Michael found it redundant beside the individual rows, and the assistant can summarize in its reply when useful. Directory reads are labeled Listed, file reads stay Read. A successful mock patch displays Edited rather than the tool name. In Manual, pending actions show no results; Approve shows normal mock results; Deny keeps expandable "Rejected by user" rows with the requested action and path, not a result. Approve for me only asks for the sample folder deletion, while Full access does not ask. No file or tool is executed.
- The production Windows build and targeted chat smoke test passed, including disclosure spacing, approval outcomes, and follow-scroll. TypeScript still reports the four known unused declarations in shared components.

## End-of-call decisions

- Michael explored making tool rows plain with only directory paths revealing Explorer, then explicitly backed out of that experiment. The worktree restores expandable tool rows. There is no folder or search navigation from tool rows. Search-query click behavior is undecided.
- Final verified directory result: opening Listed displays item names as normal plain text, one item per row, with no redundant explanation. The Windows chat smoke passed with this behavior and all approval modes.
- Sent a design suggestion to ChatGPT: concise one-line activity receipts, optional View diff when an actual diff is useful, no raw logs, and relevant evidence in the assistant reply. This is a proposal only. Wait for Michael to approve before changing the existing mock.
- The AI mock and latest notes/tests are uncommitted; no push, no live AI/provider or real tool execution.

## Afternoon approval tray follow-up

- The expanded tray uses ten-pixel content insets at all four sides, including the top of the header and bottom of the footer. Keep the header/row height match and existing collapsed-chip sizing. The hover extends slightly past the inner edges and is clipped by the outer dock, preventing a narrow side seam; the outside border stays.
- Pending approvals first display the full Approvals needed pill, then automatically expand using its measured width without taking focus or resuming the reply. The expanded header is centered within its row, with the extra top inset outside the row. A frame-by-frame Windows check confirmed the full pill precedes the monotonic opening animation. Escape while focused in the tray collapses without deciding, and hover still reopens it. The isolated Windows chat smoke and production build passed for the updated geometry and simulated Escape, along with all three mock modes.

- Expanded approval tray and composer now share one responsive width token; both horizontal edges align in standalone Chat and Editor. Windows build and targeted chat smoke verified the alignment in both views while retaining the existing collapsed pill and animation.

- V1-style text shimmer replaces dot and opacity pulse on active Thinking, Preparing reply, Exploring, and Waiting for approval. V1 uses a 300% gradient, muted/foreground/muted stops, and a two-second linear sweep; V2 maps those colors to its theme tokens. Hover/focus on Thinking shows ordinary text and reduced-motion or forced-colors users get a static readable label. Windows build and chat smoke passed, including the active Thinking and waiting shimmer.

- Preparing reply now occupies the same first-row coordinates and height as Thinking, verified in the isolated Windows build/chat smoke. Michael asked about longer invisible streaming waits and think-tag detection. Proposed: one shimmering status in the upcoming content position, rotate truthful waiting text after five seconds without displayable output; preserve accurate Waiting for approval state, stop generic splash when any visible output begins. Recognize provider-declared reasoning and supported think tags in the future stream-normalization layer, not globally in Markdown. These longer-wait and provider details are proposals, not implemented yet.

- Michael clarified that generic splash starts immediately, not after a separate Preparing response phase. WaitingSplash now starts with Working on it, rotates through Still working on your request and Waiting for the response every five seconds if mounted, and clears its timer on unmount. Current quick mock leaves before the first rotation; production Windows build and smoke verified the first label and transition to Thinking, not prolonged rotation. Real stream normalization remains future work.

## Evening tool results and diff tabs

- Read file uses an inclusive one-based start/end line range. The row shows the range; the body is literal preformatted text, no extra summary/path and no Markdown fencing. An actual trailing backtick is present in the mock fixture and was verified. Directory Read remains Listed with one plain item name per line.
- The Editor AI changes now open FileDiff tabs. Successful Patch shows Edited, successful Write shows Created for new files or Edited for overwrites, and exact +/− counters inherit the tool row font size. A tab compares the whole before-file against the whole after-file for that one tool call only; unchanged sections start folded and the breadcrumb toggle reveals/hides all context. Chat View without editor tabs keeps the existing change disclosures. No Git reads or real file changes are involved in these mock snapshots.
- Deleted text files show their removed lines and open the before-file against empty content. A successful folder delete expands to affected file names with a count, text entries can open individual deletion diffs, and binary files are just plain paths without labels/counts or text diffs. Rejected actions remain expandable with the request and no execution result. The example removed folder contains two mock files.
- Shared DiffViewer waits for the first completed Monaco diff and two animation frames for the folded layout before its canvas becomes visible; the Windows first-visible-frame check passed. Synced the exact source to canonical SoftSurfaceUI, rebuilt registry and updated TideCode manifest hash.
- Warm diff tab cache approved: active plus two recent viewer instances, only in the active project; close/evict disposes the viewer, keeps older open tabs; FileDiff document-plus/minus icon for Git and AI. AI snapshots immutable, selected live Git diff quietly revalidates without remounting, hidden Git no polling. Windows chat smoke passed same DOM reuse, folds, icon, eviction, close, deletion list and backtick case. Source Control suite also passed, including reuse, changed on-disk content revalidation and disposal.

- History diff tab now labels the original filename and first-parent commit abbreviation, arrow, then the changed filename and selected commit abbreviation, using already available History metadata (renames retain original path; root commit uses Empty). No extra Git lookup. Tooltip also uses seven-character hashes; latest build and targeted Source Control smoke passed, including rendered tooltip. Source Control previously verified both displayed hashes and exact diff cache behavior.
- Diff views now attach the same styled read-only editor feedback to both Monaco sub-editors, keeping the editor models read-only while allowing input attempts to reach Monaco. Michael confirmed live UI; isolated Windows typing test also passed and verified no source text was changed. Canonical SoftSurfaceUI DiffViewer and diffOptions synced, registry rebuilt, and hashes updated.

- Approval tray resizing is instantaneous: register and animate only the numeric opening fraction, derive width and content height from that fraction and the responsive composer/measurement. The existing 260ms expand/collapse and opacity remain; frame-by-frame Windows test confirmed the tray matched the composer immediately during three real resize moves. Long tool labels and approval paths use one-line ellipsis; preserve the 280px panel minimum, status indicators, and counts. User briefly tried removing the six-pixel activity indent, then explicitly restored it. Narrow-panel Windows smoke passed with the retained indent; after the reversal the production rebuild passed.

- Michael agreed the UI is ready as a first real AI integration baseline and asked to commit the current TideCode V2 Source Control changes locally. Latest production build passed. Chat and Source Control targeted suites passed; no full regression suite was rerun. Real model/provider streaming, reasoning normalization, tool execution and approval policy are not implemented; the next discussion is the architecture/implementation plan. Nothing pushed.

[Dec 22 handoff](index.md)
