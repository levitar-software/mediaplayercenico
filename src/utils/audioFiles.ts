import type { DesktopAudioFile, ImportedPlaylistFile, PlaylistItem } from '../types'
import { buildWaveformPeaksFromArrayBuffer } from './waveform'
import { buildWaveformPeaks } from './waveform'

const SUPPORTED_EXTENSIONS = new Set([
  'mp3',
  'wav',
  'mp4',
  'm4v',
  'mov',
  'webm',
  'avi',
  'mkv',
  'mpeg',
  'jpg',
  'jpeg',
  'png',
  'gif',
  'webp',
  'bmp',
  'svg',
])
const AUDIO_EXTENSIONS = new Set(['mp3', 'wav'])
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'])

function getExtension(name: string) {
  const parts = name.split('.')
  return parts.length > 1 ? parts.at(-1)?.toLowerCase() ?? '' : ''
}

async function extractDurationFromUrl(url: string) {
  return new Promise<number | null>((resolve) => {
    const audio = new Audio()
    const timeoutId = window.setTimeout(() => {
      cleanup()
      resolve(null)
    }, 10000)

    function cleanup() {
      window.clearTimeout(timeoutId)
      audio.onloadedmetadata = null
      audio.ondurationchange = null
      audio.onerror = null
      audio.removeAttribute('src')
      audio.load()
    }

    audio.preload = 'metadata'
    audio.src = url

    const resolveDuration = () => {
      const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null

      if (duration !== null) {
        cleanup()
        resolve(duration)
      }
    }

    audio.onloadedmetadata = resolveDuration
    audio.ondurationchange = resolveDuration
    audio.onerror = () => {
      cleanup()
      resolve(null)
    }

    audio.load()
  })
}

function shouldExtractDuration(extension: string) {
  return !IMAGE_EXTENSIONS.has(extension.toLowerCase())
}

async function extractDurationFromArrayBuffer(arrayBuffer: ArrayBuffer) {
  const context = new AudioContext()

  try {
    const audioBuffer = await context.decodeAudioData(arrayBuffer.slice(0))
    return Number.isFinite(audioBuffer.duration) && audioBuffer.duration > 0 ? audioBuffer.duration : null
  } catch {
    return null
  } finally {
    await context.close()
  }
}

async function extractDurationForDesktopAudio(file: DesktopAudioFile, extension: string) {
  const normalizedExtension = extension.toLowerCase()

  if (AUDIO_EXTENSIONS.has(normalizedExtension)) {
    const metadataDuration = await extractDurationFromUrl(file.objectUrl)

    if (metadataDuration !== null) {
      return metadataDuration
    }

    try {
      return await extractDurationFromArrayBuffer(await window.playerDesktop.readAudioFile(file.path))
    } catch {
      return null
    }
  }

  return extractDurationFromUrl(file.objectUrl)
}

async function extractDurationForDroppedFile(file: File, objectUrl: string, extension: string) {
  const normalizedExtension = extension.toLowerCase()

  if (AUDIO_EXTENSIONS.has(normalizedExtension)) {
    const metadataDuration = await extractDurationFromUrl(objectUrl)

    if (metadataDuration !== null) {
      return metadataDuration
    }

    try {
      return await extractDurationFromArrayBuffer(await file.arrayBuffer())
    } catch {
      return null
    }
  }

  return extractDurationFromUrl(objectUrl)
}

function getFileStorageKey(name: string, size: number, lastModified: number) {
  return `${name}::${size}::${lastModified}`
}

async function buildDesktopWaveformPeaks(file: DesktopAudioFile) {
  return buildWaveformPeaksFromArrayBuffer(await window.playerDesktop.readAudioFile(file.path))
}

export async function createPlaylistItemsFromDesktopFiles(files: DesktopAudioFile[], startInsertionOrder = 0) {
  const supportedFiles = files.filter((file) => SUPPORTED_EXTENSIONS.has(getExtension(file.name)))

  const items = await Promise.all(
    supportedFiles.map(async (file, index) => {
      const extension = getExtension(file.name).toUpperCase()
      const duration = shouldExtractDuration(extension) ? await extractDurationForDesktopAudio(file, extension) : null
      const storageKey = getFileStorageKey(file.name, file.size, file.lastModified)

      const item: PlaylistItem = {
        id: `${storageKey}-${index}`,
        filePath: file.path,
        storageKey,
        insertionOrder: startInsertionOrder + index,
        name: file.name,
        size: file.size,
        lastModified: file.lastModified,
        notes: '',
        extension,
        duration,
        objectUrl: file.objectUrl,
        status: 'ready',
        getWaveform: () => buildDesktopWaveformPeaks(file),
      }

      return item
    }),
  )

  items.sort((left, right) => left.name.localeCompare(right.name, 'pt-BR', { sensitivity: 'base' }))

  return items.map((item, index) => ({
    ...item,
    insertionOrder: startInsertionOrder + index,
  }))
}

export async function createPlaylistItemsFromImportedFiles(files: ImportedPlaylistFile[], startInsertionOrder = 0) {
  const supportedFiles = files.filter((file) => SUPPORTED_EXTENSIONS.has(getExtension(file.name)))

  return Promise.all(
    supportedFiles.map(async (file, index) => {
      const extension = getExtension(file.importedName || file.name).toUpperCase()
      const duration = shouldExtractDuration(extension) ? await extractDurationForDesktopAudio(file, extension) : null

      const item: PlaylistItem = {
        id: file.importedId,
        filePath: file.path,
        storageKey: file.importedStorageKey,
        insertionOrder: startInsertionOrder + index,
        name: file.importedName,
        size: file.size,
        lastModified: file.lastModified,
        notes: file.importedNotes,
        extension,
        duration,
        objectUrl: file.objectUrl,
        status: 'ready',
        getWaveform: () => buildDesktopWaveformPeaks(file),
      }

      return item
    }),
  )
}

export async function createPlaylistItemsFromDroppedFiles(files: File[], startInsertionOrder = 0) {
  const supportedFiles = files.filter((file) => SUPPORTED_EXTENSIONS.has(getExtension(file.name)))

  const items = await Promise.all(
    supportedFiles.map(async (file, index) => {
      const objectUrl = URL.createObjectURL(file)
      const extension = getExtension(file.name).toUpperCase()
      const duration = shouldExtractDuration(extension) ? await extractDurationForDroppedFile(file, objectUrl, extension) : null
      const storageKey = getFileStorageKey(file.name, file.size, file.lastModified)
      const filePath = typeof (file as File & { path?: string }).path === 'string' ? (file as File & { path?: string }).path?.trim() ?? '' : ''

      const item: PlaylistItem = {
        id: `${storageKey}-${index}`,
        file,
        filePath: filePath || undefined,
        storageKey,
        insertionOrder: startInsertionOrder + index,
        name: file.name,
        size: file.size,
        lastModified: file.lastModified,
        notes: '',
        extension,
        duration,
        objectUrl,
        status: 'ready',
        getWaveform: () => buildWaveformPeaks(file),
      }

      return item
    }),
  )

  items.sort((left, right) => left.name.localeCompare(right.name, 'pt-BR', { sensitivity: 'base' }))

  return items.map((item, index) => ({
    ...item,
    insertionOrder: startInsertionOrder + index,
  }))
}
