import type { AiResult } from './ai'

export interface ChatThreadMetadata {
  id: string; title: string; projectId: string; updatedAt: number; providerProfileId: string; pinned: boolean; archived: boolean
}
export interface StoredChatMessage {
  role: 'user' | 'assistant'; text: string
  live?: { id: string; status: 'running' | 'completed' | 'cancelled' | 'error'; reasoning: string; model: string; startedAt: number; reasoningStartedAt?: number; firstTextAt?: number; finishedAt?: number; error?: string; usage?: { inputTokens: number; outputTokens: number } }
}
export interface ChatStartRequest {
  id: string; threadId: string; projectId: string; title: string; profileId: string; model: string; effort?: string; text: string
}
export type ChatThreadPatch = { title: string } | { pinned: boolean } | { archived: boolean }
export interface ChatHistoryBridge {
  list(): Promise<AiResult<ChatThreadMetadata[]>>
  read(id: string): Promise<AiResult<StoredChatMessage[]>>
  update(id: string, patch: ChatThreadPatch): Promise<AiResult<ChatThreadMetadata>>
  deleteArchived(id: string): Promise<AiResult<void>>
}
