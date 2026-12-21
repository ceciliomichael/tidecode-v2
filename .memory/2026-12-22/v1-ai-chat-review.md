# V1 AI chat component review

Status: inspected V1 and V2 source; no chat implementation started.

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

Design and test this as one coherent mock conversation before enabling any runtime behavior. Use existing V2 Markdown, code and diffs. Proposed fixtures: waiting, active/completed Thinking, a reply long enough to demonstrate follow-scroll, grouped reads/search, and successful, failed and truncated results. Next action is to wait for Michael's approval, then scope a file-by-file implementation plan to the approved components only.

[Dec 22 handoff](index.md)
