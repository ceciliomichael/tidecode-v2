import { randomUUID } from 'node:crypto'
import { lstat, mkdir, open, realpath, rename, unlink } from 'node:fs/promises'
import path from 'node:path'

type ProfileFile = 'projects.json' | 'workspace-state.json'

export function isMissing(error: unknown) {
  return (error as NodeJS.ErrnoException | null)?.code === 'ENOENT'
}

function invalidProfileLocation() {
  return new Error('Invalid TideCode V2 profile location or file.')
}

export async function profileDirectory(home: string, create: boolean) {
  let directory = await realpath(home)
  for (const segment of ['.tidecode', 'v2']) {
    directory = path.join(directory, segment)
    if (create) {
      await mkdir(directory, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'EEXIST') throw error
      })
    }
    const info = await lstat(directory)
    if (!info.isDirectory() || info.isSymbolicLink() || path.relative(directory, await realpath(directory)) !== '') {
      throw invalidProfileLocation()
    }
  }
  return directory
}

async function profileFile(directory: string, name: ProfileFile, limit: number) {
  const file = path.join(directory, name)
  try {
    const info = await lstat(file)
    if (!info.isFile() || info.isSymbolicLink() || info.size > limit ||
        path.relative(file, await realpath(file)) !== '') throw invalidProfileLocation()
  } catch (error) {
    if (!isMissing(error)) throw error
  }
  return file
}

export async function readProfileFile(home: string, name: ProfileFile, limit: number) {
  try {
    const file = await profileFile(await profileDirectory(home, false), name, limit)
    const handle = await open(file, 'r')
    try {
      const info = await handle.stat()
      const current = await lstat(file)
      if (!info.isFile() || !current.isFile() || current.isSymbolicLink() ||
          info.ino !== current.ino || info.dev !== current.dev || info.size > limit) throw invalidProfileLocation()
      const buffer = Buffer.alloc(info.size + 1)
      let size = 0
      while (size < buffer.length) {
        const { bytesRead } = await handle.read(buffer, size, buffer.length - size, size)
        if (!bytesRead) break
        size += bytesRead
      }
      if (size !== info.size) throw invalidProfileLocation()
      return buffer.toString('utf8', 0, size)
    } finally {
      await handle.close()
    }
  } catch (error) {
    if (isMissing(error)) return null
    throw error
  }
}

export async function writeProfileFile(home: string, name: ProfileFile, limit: number, contents: string) {
  if (Buffer.byteLength(contents) > limit) throw invalidProfileLocation()
  const directory = await profileDirectory(home, true)
  const file = await profileFile(directory, name, limit)
  const temporary = path.join(directory, name + '-' + randomUUID() + '.tmp')
  const handle = await open(temporary, 'wx', 0o600)
  try {
    try {
      await handle.writeFile(contents, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    if (directory !== await profileDirectory(home, false)) throw invalidProfileLocation()
    await profileFile(directory, name, limit)
    await rename(temporary, file)
  } finally {
    await unlink(temporary).catch(() => undefined)
  }
}
