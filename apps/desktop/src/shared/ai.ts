import type { CustomProvider, CustomProviderInput, CustomReasoningDraft, ReasoningType } from './customProviders'

export function formatReasoningEffort(effort: string): string {
  return !effort ? 'Default' : effort === 'xhigh' ? 'Extra High' : /^\d+$/.test(effort) ? Number(effort).toLocaleString('en-US') + ' tokens' : effort.charAt(0).toUpperCase() + effort.slice(1)
}
export interface AiModelSelection { model: string; effort: string }
export interface AiTaskModelSelection { profileId: string; modelId: string; effort: string }
export const gitTaskContextLimit = 32_768
export interface GitMessageRequest {
  id: string; projectId: string; version: string; branch: string; selection: AiTaskModelSelection
}
export const approvalModes = ['Manual', 'Approve for me', 'Full access'] as const
export type ApprovalMode = typeof approvalModes[number]
export interface AiModel {
  id: string; name: string; efforts: string[]; enabled: boolean
  contextWindowTokens?: number
  profileId?: string; providerKind?: 'custom'; providerName?: string; defaultEffort?: string; reasoningMode?: ReasoningType
}
export const aiModelKey = (model: Pick<AiModel,'id'|'profileId'|'providerKind'>) =>
  model.providerKind === 'custom' ? model.profileId + ':' + model.id : model.id
export interface AiProfile { id: string; label: string; email?: string; connected: boolean; planEnabled: boolean }
export interface AiProviderState { profiles: AiProfile[]; activeId?: string; models: AiModel[]; customProviders?: CustomProvider[] }
export interface AiTextMessage { role: 'user' | 'assistant'; content: string }
export interface AiRunRequest { id: string; profileId: string; model: string; effort?: string; messages: AiTextMessage[]; system?: string; task?: true }
export type AiRunEvent = { id: string; type: 'text' | 'reasoning'; delta: string }
  | { id: string; type: 'completed'; usage?: { inputTokens: number; outputTokens: number } }
  | { id: string; type: 'cancelled' }
  | { id: string; type: 'withdrawn'; threadId: string; threadRemoved: boolean }
  | { id: string; type: 'error'; message: string }
export type AiResult<T> = { ok: true; value: T } | { ok: false; message: string }
export interface AiBridge {
  state(): Promise<AiResult<AiProviderState>>
  signIn(profileId?: string): Promise<AiResult<AiProviderState>>
  cancelSignIn(): Promise<AiResult<void>>
  select(profileId: string): Promise<AiResult<AiProviderState>>
  disconnect(profileId: string): Promise<AiResult<AiProviderState>>
  refreshModels(): Promise<AiResult<AiProviderState>>
  setModelEnabled(modelId: string, enabled: boolean, profileId?: string): Promise<AiResult<AiProviderState>>
  saveCustomProvider(input: CustomProviderInput): Promise<AiResult<AiProviderState>>
  updateCustomModel(profileId: string, modelId: string, reasoning: CustomReasoningDraft, contextWindowTokens: number | null): Promise<AiResult<AiProviderState>>
  removeCustomProvider(id: string): Promise<AiResult<AiProviderState>>
  refreshCustomProvider(id: string): Promise<AiResult<AiProviderState>>
  manageUsage(): Promise<AiResult<void>>
  generateGitMessage(request: GitMessageRequest): Promise<AiResult<{ message: string }>>
  cancelGitMessage(id: string): Promise<AiResult<void>>
  start(request: import('./chatHistory').ChatStartRequest): Promise<AiResult<{ text: string }>>
  cancel(id: string, withdrawEmpty?: boolean): Promise<AiResult<void>>
  onRunEvent(receive: (event: AiRunEvent) => void): () => void
}
