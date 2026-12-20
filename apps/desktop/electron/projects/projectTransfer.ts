import { execFile } from 'node:child_process'
import { constants, type Stats } from 'node:fs'
import { link, lstat, mkdtemp, open, rename, rmdir, unlink, type FileHandle } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { inspectProjectTarget, parseProjectReference, sameEntry, WorkspaceAccessError } from './projectFilesystem'

interface CapturedFile {
  parts: string[]
  info: Stats
}

const runExecutable = promisify(execFile)

function sameVersion(left: Stats, right: Stats) {
  return left.isFile() && right.isFile() && sameEntry(left, right) &&
    left.size === right.size && left.mtimeMs === right.mtimeMs
}

function changedSource() {
  return new WorkspaceAccessError('The source file changed. Select it again before transferring.')
}

function changedEntry() {
  return new WorkspaceAccessError('The selected file changed. Select it again and retry.')
}

async function verifyCaptured(root: string, source: CapturedFile) {
  const current = await inspectProjectTarget(root, source.parts)
  if (!source.info.ino || !sameVersion(source.info, current.info) || source.info.ctimeMs !== current.info.ctimeMs) {
    throw changedEntry()
  }
  return current
}

export async function captureProjectFile(root: string, relative: unknown): Promise<CapturedFile> {
  const parts = parseProjectReference(relative)
  const { info } = await inspectProjectTarget(root, parts)
  if (!info.isFile() || !parts.length) throw new WorkspaceAccessError('Only regular files can be transferred.')
  return { parts, info }
}

export async function captureProjectFolder(root: string, relative: unknown): Promise<CapturedFile> {
  const parts = parseProjectReference(relative)
  if (!parts.length) throw new WorkspaceAccessError('The project root cannot be renamed here.')
  const { info } = await inspectProjectTarget(root, parts)
  if (!info.isDirectory() || !info.ino) throw new WorkspaceAccessError('Select a regular project folder.')
  return { parts, info }
}

export function folderRenameDestination(source: CapturedFile, basename: unknown) {
  if (!source.parts.length || !source.info.isDirectory() || typeof basename !== 'string' || basename.length > 255) {
    throw new WorkspaceAccessError('Enter a valid folder name.')
  }
  const name = basename.trim()
  if (parseProjectReference(name).length !== 1) throw new WorkspaceAccessError('Enter one name without a folder path.')
  const current = source.parts.at(-1)!
  if (name !== current && name.toLowerCase() === current.toLowerCase()) {
    throw new WorkspaceAccessError('Changing only the letter case is not supported.')
  }
  return [...source.parts.slice(0, -1), name].join('/')
}

export async function renameProjectFolder(root: string, source: CapturedFile, destination: string) {
  const windows = process.env.SystemRoot
  if (process.platform !== 'win32' || !windows || !path.win32.isAbsolute(windows)) {
    throw new WorkspaceAccessError('A safe folder rename is only available on Windows.')
  }
  const original = await inspectProjectTarget(root, source.parts)
  if (!original.info.isDirectory() || !sameEntry(source.info, original.info)) {
    throw new WorkspaceAccessError('The selected folder changed. Select it again and retry.')
  }
  const parts = parseProjectReference(destination)
  const parent = await inspectProjectTarget(root, parts.slice(0, -1))
  const target = path.join(parent.target, parts.at(-1)!)
  const powershell = path.win32.join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  try {
    // Directory.Move provides a no-overwrite operation, even when the
    // destination appears after the rename was requested.
    await runExecutable(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
      "$ErrorActionPreference = 'Stop'; [System.IO.Directory]::Move($env:TIDECODE_RENAME_FROM, $env:TIDECODE_RENAME_TO)"], {
      env: { ...process.env, TIDECODE_RENAME_FROM: original.target, TIDECODE_RENAME_TO: target },
      windowsHide: true, timeout: 8000, maxBuffer: 4096,
    })
  } catch {
    const current = await inspectProjectTarget(root, parts).catch(() => undefined)
    // A helper interrupted after Windows completed the operation still has
    // to update the open tabs to the new location.
    if (current?.info.isDirectory() && sameEntry(source.info, current.info)) return destination
    if (await lstat(target).then(() => true, () => false)) {
      throw new WorkspaceAccessError('A file or folder with this name already exists.')
    }
    throw new WorkspaceAccessError('Could not rename this folder. It may be open in another program.')
  }
  return destination
}

async function makeStage(root: string, container: string, identity: Stats) {
  const relative = path.relative(root, container).split(path.sep).join('/')
  const verified = await inspectProjectTarget(root, parseProjectReference(relative))
  if (!sameEntry(verified.info, identity)) throw new WorkspaceAccessError('The containing folder changed.')
  const directory = await mkdtemp(path.join(container, '.tidecode-transfer-'))
  const parts = parseProjectReference(path.relative(root, directory).split(path.sep).join('/'))
  const inspection = await inspectProjectTarget(root, parts)
  return { directory, file: path.join(directory, 'file'), parts, identity: inspection.info }
}

type Stage = Awaited<ReturnType<typeof makeStage>>

async function stagedFile(root: string, stage: Stage) {
  const folder = await inspectProjectTarget(root, stage.parts)
  if (!sameEntry(stage.identity, folder.info)) throw new WorkspaceAccessError('The transfer staging folder changed.')
  return inspectProjectTarget(root, [...stage.parts, 'file'])
}

async function discardStage(root: string, stage: Stage, owned?: Stats) {
  try {
    if (owned) {
      const file = await stagedFile(root, stage)
      if (!sameEntry(owned, file.info)) return
      await unlink(file.target)
    }
    const folder = await inspectProjectTarget(root, stage.parts)
    if (sameEntry(stage.identity, folder.info)) await rmdir(folder.target)
  } catch { /* Do not remove an unverified file or a nonempty folder. */ }
}

async function requireExclusivePublication(root: string, stage: Stage) {
  const name = 'rename-probe'
  const targetName = 'rename-probe-link'
  const probe = await open(path.join(stage.directory, name), 'wx', 0o600)
  const identity = await probe.stat().finally(() => probe.close())
  let linked = false
  try {
    const original = await inspectProjectTarget(root, [...stage.parts, name])
    if (!sameEntry(identity, original.info)) throw changedEntry()
    await link(original.target, path.join(stage.directory, targetName))
    linked = true
  } catch {
    throw new WorkspaceAccessError('This folder does not support a safe no-overwrite rename.')
  } finally {
    for (const basename of linked ? [targetName, name] : [name]) {
      try {
        const file = await inspectProjectTarget(root, [...stage.parts, basename])
        if (sameEntry(identity, file.info)) await unlink(file.target)
      } catch { /* Never remove an unverified probe. */ }
    }
  }
}

export async function renameProjectFile(root: string, source: CapturedFile, basename: unknown) {
  if (typeof basename !== 'string' || basename.length > 255) throw new WorkspaceAccessError('Enter a valid file name.')
  const name = basename.trim()
  if (parseProjectReference(name).length !== 1) throw new WorkspaceAccessError('Enter one name without a folder path.')
  const currentName = source.parts.at(-1)!
  const original = await verifyCaptured(root, source)
  if (name === currentName) return source.parts.join('/')
  if (name.toLowerCase() === currentName.toLowerCase()) throw new WorkspaceAccessError('Changing only the letter case is not supported.')
  const directoryParts = source.parts.slice(0, -1)
  const parent = await inspectProjectTarget(root, directoryParts)
  const target = path.join(parent.target, name)
  const taken = () => new WorkspaceAccessError('A file or folder with this name already exists.')
  try {
    await lstat(target)
    throw taken()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  const stage = await makeStage(root, parent.target, parent.info)
  let reserved = false
  let owned: Stats | undefined
  try {
    await requireExclusivePublication(root, stage)
    const verifiedParent = await inspectProjectTarget(root, directoryParts)
    if (!sameEntry(parent.info, verifiedParent.info)) throw changedEntry()
    const verified = await verifyCaptured(root, source)
    await rename(verified.target, stage.file)
    reserved = true
    const stashed = await stagedFile(root, stage)
    if (!sameVersion(source.info, stashed.info)) throw changedEntry()
    owned = stashed.info
    const destinationParent = await inspectProjectTarget(root, directoryParts)
    if (!sameEntry(parent.info, destinationParent.info)) throw changedEntry()

    // The exclusive link keeps the original inode, permissions and file data; it
    // cannot overwrite a destination that appeared after the initial check.
    await link(stashed.target, target).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'EEXIST') throw taken()
      throw new WorkspaceAccessError('This folder does not support a safe no-overwrite rename.')
    })
    const published = await inspectProjectTarget(root, [...directoryParts, name])
    if (!sameVersion(stashed.info, published.info)) throw changedEntry()
    reserved = false
    return [...directoryParts, name].join('/')
  } catch (error) {
    if (reserved) {
      try {
        const stashed = await stagedFile(root, stage)
        const restoreParent = await inspectProjectTarget(root, directoryParts)
        if (!sameEntry(parent.info, restoreParent.info)) throw changedEntry()
        await link(stashed.target, original.target)
        owned = stashed.info
        reserved = false
      } catch {
        throw new WorkspaceAccessError(`The rename could not finish. The file was kept at ${stage.parts.join('/')}/file.`)
      }
    }
    throw error
  } finally {
    if (!reserved) await discardStage(root, stage, owned)
  }
}

async function requireFixedWindowsVolume(target: string) {
  const unavailable = () => new WorkspaceAccessError('This location cannot be safely moved to the Windows Recycle Bin. No file was permanently deleted.')
  const drive = path.win32.parse(target).root
  const windows = process.env.SystemRoot
  if (process.platform !== 'win32' || !/^[a-z]:\\$/i.test(drive) || !windows || !path.win32.isAbsolute(windows)) throw unavailable()
  const powershell = path.win32.join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  try {
    // DriveInfo uses Windows GetDriveType and distinguishes mapped remote drives
    // from local fixed disks. The verified drive is data, never script content.
    const { stdout } = await runExecutable(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
      '[int]([System.IO.DriveInfo]::new($env:TIDECODE_RECYCLE_DRIVE).DriveType)'], {
      env: { ...process.env, TIDECODE_RECYCLE_DRIVE: drive }, windowsHide: true, timeout: 4000, maxBuffer: 4096,
    })
    if (stdout.trim() !== '3') throw unavailable()
  } catch { throw unavailable() }
}

export async function recycleProjectFile(root: string, source: CapturedFile, recycle: (filename: string) => Promise<void>) {
  const requested = await verifyCaptured(root, source)
  await requireFixedWindowsVolume(requested.target)
  const confirmed = await verifyCaptured(root, source)
  if (requested.target !== confirmed.target) throw changedEntry()
  try {
    // Electron's Windows trash operation aborts when recycling isn't possible.
    // Never retry with a destructive operation on this path.
    await recycle(confirmed.target)
  } catch {
    throw new WorkspaceAccessError('Windows could not move the file to the Recycle Bin. No permanent deletion was attempted.')
  }
  try {
    await lstat(confirmed.target)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
  throw new WorkspaceAccessError('The original path still exists or was recreated. TideCode did not try to remove it again.')
}

async function finishMove(root: string, source: CapturedFile, verifyDestination: () => Promise<void>) {
  const original = await inspectProjectTarget(root, source.parts)
  if (!sameVersion(source.info, original.info)) throw changedSource()
  const parent = await inspectProjectTarget(root, source.parts.slice(0, -1))
  const stage = await makeStage(root, parent.target, parent.info)
  let movedToStage = false
  try {
    const verified = await inspectProjectTarget(root, source.parts)
    if (!sameVersion(source.info, verified.info)) throw changedSource()
    await rename(verified.target, stage.file)
    movedToStage = true
    const stashed = await stagedFile(root, stage)
    let safeToRemove = false
    if (sameVersion(source.info, stashed.info)) {
      try {
        await verifyDestination()
        safeToRemove = true
      } catch { /* A lost destination never authorizes unlinking the source. */ }
    }
    if (!safeToRemove) {
      // Preserve a concurrently replaced source. Restoration must not overwrite a new entry.
      await link(stashed.target, original.target)
      await discardStage(root, stage, stashed.info)
      movedToStage = false
      throw changedSource()
    }
    await unlink(stashed.target)
    movedToStage = false
    await discardStage(root, stage)
  } catch (error) {
    if (movedToStage) {
      throw new WorkspaceAccessError(`The destination was copied. The original was kept at ${stage.parts.join('/')}/file.`)
    }
    await discardStage(root, stage)
    throw error
  }
}

async function copyBytes(input: FileHandle, output: FileHandle, length: number) {
  const buffer = Buffer.alloc(Math.min(length, 64 * 1024))
  for (let position = 0; position < length;) {
    const { bytesRead } = await input.read(buffer, 0, Math.min(buffer.length, length - position), position)
    if (!bytesRead) throw changedSource()
    for (let written = 0; written < bytesRead;) {
      const { bytesWritten } = await output.write(buffer, written, bytesRead - written, position + written)
      if (!bytesWritten) throw new WorkspaceAccessError('The destination could not be written.')
      written += bytesWritten
    }
    position += bytesRead
  }
}

export async function transferProjectFile(root: string, source: CapturedFile, destination: unknown, move: boolean) {
  const directoryParts = parseProjectReference(destination)
  const name = source.parts.at(-1)!
  const targetDirectory = await inspectProjectTarget(root, directoryParts)
  if (!targetDirectory.info.isDirectory()) throw new WorkspaceAccessError('Choose a destination folder.')
  const original = await inspectProjectTarget(root, source.parts)
  if (!sameVersion(source.info, original.info)) throw changedSource()
  const final = path.join(targetDirectory.target, name)
  if (!path.relative(original.target, final)) throw new WorkspaceAccessError('The file is already in this folder.')
  try {
    await lstat(final)
    throw new WorkspaceAccessError('A file or folder with this name already exists at the destination.')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  const flags = constants.O_RDONLY | (process.platform === 'win32' ? 0 : constants.O_NOFOLLOW | constants.O_NONBLOCK)
  const input = await open(original.target, flags)
  let stage: Stage | undefined
  let owned: Stats | undefined
  try {
    const [opened, verified] = await Promise.all([input.stat(), inspectProjectTarget(root, source.parts)])
    if (!sameVersion(source.info, opened) || !sameVersion(opened, verified.info)) throw changedSource()
    stage = await makeStage(root, targetDirectory.target, targetDirectory.info)
    const output = await open(stage.file, 'wx', opened.mode & 0o777)
    try {
      owned = await output.stat()
      await copyBytes(input, output, opened.size)
      await output.sync()
      if ((await output.stat()).size !== opened.size || !sameVersion(opened, await input.stat())) throw changedSource()
    } finally {
      await output.close()
    }

    const [copied, currentSource, target] = await Promise.all([
      stagedFile(root, stage), inspectProjectTarget(root, source.parts), inspectProjectTarget(root, directoryParts),
    ])
    if (!sameVersion(source.info, currentSource.info)) throw changedSource()
    if (!sameEntry(copied.info, owned) || copied.info.size !== opened.size || !sameEntry(targetDirectory.info, target.info)) {
      throw new WorkspaceAccessError('The destination changed. No file was replaced.')
    }
    // Publish the complete copy without a check-then-overwrite race. Do not weaken
    // this guarantee on filesystems that don't support exclusive hard links.
    await link(copied.target, final).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'EEXIST') throw new WorkspaceAccessError('A file or folder with this name already exists at the destination.')
      throw new WorkspaceAccessError('This folder does not support a safe no-overwrite transfer.')
    })
    const verifyDestination = async () => {
      const [file, parent] = await Promise.all([
        inspectProjectTarget(root, [...directoryParts, name]), inspectProjectTarget(root, directoryParts),
      ])
      if (!sameVersion(file.info, copied.info) || !sameEntry(parent.info, targetDirectory.info)) {
        throw new WorkspaceAccessError('The destination changed after copying. The original was kept.')
      }
    }
    await verifyDestination()
    if (move) {
      await input.close()
      try {
        await finishMove(root, source, verifyDestination)
      } catch (error) {
        if (error instanceof WorkspaceAccessError && error.message.startsWith('The destination was copied.')) throw error
        throw new WorkspaceAccessError('The destination was copied, but the original was not removed.')
      }
    }
    return [...directoryParts, name].join('/')
  } finally {
    if (input.fd !== -1) await input.close()
    if (stage) await discardStage(root, stage, owned)
  }
}
