import type { AiModel } from '../../../../src/shared/ai'
import type { CustomProfile } from '../custom/configuration'
import lockfile from 'proper-lockfile'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { safeStorage } from 'electron'

export interface Tokens { access: string; refresh: string; idToken?: string; expiresAt: number; earliestRefreshAt: number; scopes: string[] }
export interface Profile { id: string; label: string; clientId: string; subject?: string; email?: string; tokens?: Tokens; enabledModels?: string[]; cachedModels?: Omit<AiModel, 'enabled'>[] }
export interface AccountData { version: 1; hostId: string; activeId?: string; profiles: Profile[]; customProviders?: CustomProfile[] }
export class CredentialStore {
  readonly file: string
  constructor(home: string) { this.file = path.join(home, '.tidecode', 'v2', 'ai', 'chatgpt.enc') }
  private async requireEncryption() {
    if (!await safeStorage.isAsyncEncryptionAvailable() || (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) throw new Error('Secure credential storage is unavailable on this computer.')
  }
  async withLock<T>(action: () => Promise<T>): Promise<T> {
    const directory = path.dirname(this.file)
    await mkdir(directory, { recursive: true })
    const release = await lockfile.lock(directory, { stale: 30_000, retries: { retries: 3, minTimeout: 100, maxTimeout: 400 } })
    try { return await action() } finally { await release() }
  }
  async load(): Promise<AccountData> {
    await this.requireEncryption()
    try {
      const decrypted = await safeStorage.decryptStringAsync(await readFile(this.file))
      const data = JSON.parse(decrypted.result) as AccountData
      if (data.version !== 1 || !data.hostId || !Array.isArray(data.profiles) || (data.customProviders !== undefined && !Array.isArray(data.customProviders))) throw new Error('Invalid credential store.')
      return data
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('Could not read protected AI credentials.')
      return { version: 1, hostId: `urn:uuid:${randomUUID()}`, profiles: [] }
    }
  }
  async save(data: AccountData) {
    await this.requireEncryption()
    await mkdir(path.dirname(this.file), { recursive: true })
    const temp = `${this.file}.${randomUUID()}.tmp`
    await writeFile(temp, await safeStorage.encryptStringAsync(JSON.stringify(data)), { mode: 0o600, flag: 'wx' })
    await rename(temp, this.file)
  }
}
