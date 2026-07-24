const { app, BrowserWindow, dialog, ipcMain, net, protocol, screen, session, shell } = require('electron')
const { createReadStream } = require('node:fs')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { Readable } = require('node:stream')
const { fileURLToPath, pathToFileURL } = require('node:url')
const easymidi = require('easymidi')
const { showFolderTreeDialog } = require('./folder-picker.cjs')
const { getSystemVolume, setSystemVolume } = require('./system-volume.cjs')
const { listCaptureEndpoints } = require('./audio-endpoints.cjs')

const APP_PROTOCOL = 'app'
const APP_PROTOCOL_HOST = 'local'
const APP_MEDIA_HOST = 'media'
const APP_DIST_PATH = path.join(__dirname, '..', 'dist')
const DEV_SERVER_URL = typeof process.env.DEV_SERVER_URL === 'string' ? process.env.DEV_SERVER_URL.trim() : ''

app.commandLine.appendSwitch('use-winrt-midi-api', 'enabled')
app.commandLine.appendSwitch('enable-web-midi')
app.commandLine.appendSwitch('enable-blink-features', 'WebMidi')
app.commandLine.appendSwitch('unsafely-treat-insecure-origin-as-secure', `${APP_PROTOCOL}://${APP_PROTOCOL_HOST}`)

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_PROTOCOL,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
])

const PLAYLIST_MEDIA_EXTENSIONS = [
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
]
const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.svg'])
const SOUND_EFFECT_AUDIO_EXTENSIONS = ['mp3', 'wav']
const SUPPORTED_EXTENSIONS = new Set(PLAYLIST_MEDIA_EXTENSIONS.map((extension) => `.${extension}`))
const PLAYER_STATE_FILE = 'player-state.json'
const EXPORTED_PLAYLIST_VERSION = 1
const DEFAULT_CROSSFADE_SECONDS = 3
const APP_WINDOW_TITLE = 'Media Player Show v1.4 Beta'
const APP_ICON_PATH = path.join(__dirname, '..', 'assets', 'icone.ico')
const SPLASH_MIN_DURATION_MS = 1200
const STARTUP_READY_TIMEOUT_MS = 15000
const SPLASH_ACCESS_PASSWORD = 'guto'
const DEFAULT_INTERFACE_ZOOM_PERCENT = 100
const INTERFACE_ZOOM_PRESETS = [90, 100, 110, 125, 150]
let projectorWindow = null
let projectorDisplayId = null
let projectorState = null
let idleProjectionSuppressedForSession = false
let videoPreviewWindow = null
let videoPreviewState = null
let mainAppWindow = null
const gotSingleInstanceLock = app.requestSingleInstanceLock()
let pendingExternalFolderPath = ''
const guardedWebContents = new WeakSet()
let midiNativeEnabled = false
let midiNativeSelectedInputId = ''
let midiNativeInput = null
let midiNativeLastMessage = null
let midiNativePollInterval = null
let midiNativeLastInputsSignature = ''

function getLaunchDirectoryPath(argv, ignoredPaths = []) {
  if (!Array.isArray(argv)) {
    return ''
  }

  const normalizedIgnoredPaths = ignoredPaths
    .filter((value) => typeof value === 'string' && value.trim().length > 0)
    .map((value) => path.resolve(value.trim()).toLowerCase())

  for (const value of argv) {
    if (typeof value !== 'string') {
      continue
    }

    const trimmedValue = value.trim()

    if (!trimmedValue || trimmedValue.startsWith('-')) {
      continue
    }

    try {
      if (path.extname(trimmedValue)) {
        continue
      }

      const resolvedPath = path.resolve(trimmedValue)

      if (normalizedIgnoredPaths.includes(resolvedPath.toLowerCase())) {
        continue
      }

      const stat = require('node:fs').statSync(resolvedPath)

      if (stat.isDirectory()) {
        return resolvedPath
      }
    } catch {
      // Ignore non-existent or inaccessible paths while scanning launch args.
    }
  }

  return ''
}

function dispatchExternalFolderDrop(targetPath) {
  if (!targetPath) {
    return
  }

  if (!mainAppWindow || mainAppWindow.isDestroyed()) {
    pendingExternalFolderPath = targetPath
    return
  }

  pendingExternalFolderPath = ''
  mainAppWindow.webContents.send('app:external-folder-drop', {
    path: targetPath,
  })
}

function isInternalAppFileUrl(navigationUrl) {
  try {
    const parsedUrl = new URL(navigationUrl)

    if (DEV_SERVER_URL && navigationUrl.startsWith(DEV_SERVER_URL)) {
      return true
    }

    if (parsedUrl.protocol === `${APP_PROTOCOL}:`) {
      const targetPath = resolveAppProtocolPath(parsedUrl)
      return Boolean(targetPath)
    }

    const targetPath = fileURLToPath(navigationUrl)
    const normalizedTargetPath = path.resolve(targetPath).toLowerCase()
    const internalRoots = [APP_DIST_PATH, __dirname]

    return internalRoots.some((rootPath) => {
      const normalizedRootPath = path.resolve(rootPath).toLowerCase()
      return normalizedTargetPath === normalizedRootPath || normalizedTargetPath.startsWith(`${normalizedRootPath}${path.sep}`)
    })
  } catch {
    return false
  }
}

function resolveAppProtocolPath(requestUrl) {
  try {
    const parsedUrl = typeof requestUrl === 'string' ? new URL(requestUrl) : requestUrl

    if (parsedUrl.protocol !== `${APP_PROTOCOL}:` || parsedUrl.hostname !== APP_PROTOCOL_HOST) {
      return ''
    }

    const relativePath = decodeURIComponent(parsedUrl.pathname === '/' ? '/index.html' : parsedUrl.pathname)
    const normalizedRelativePath = relativePath.replace(/^\/+/, '')
    const resolvedPath = path.resolve(APP_DIST_PATH, normalizedRelativePath)
    const normalizedDistRoot = path.resolve(APP_DIST_PATH).toLowerCase()
    const normalizedResolvedPath = resolvedPath.toLowerCase()

    if (
      normalizedResolvedPath !== normalizedDistRoot &&
      !normalizedResolvedPath.startsWith(`${normalizedDistRoot}${path.sep}`)
    ) {
      return ''
    }

    return resolvedPath
  } catch {
    return ''
  }
}

function getAppProtocolUrl(relativePath = 'index.html') {
  const normalizedPath = relativePath.replace(/^\/+/, '')
  return `${APP_PROTOCOL}://${APP_PROTOCOL_HOST}/${normalizedPath}`
}

function getAppMediaUrl(filePath) {
  return `${APP_PROTOCOL}://${APP_MEDIA_HOST}/file?path=${encodeURIComponent(filePath)}`
}

function listNativeMidiInputs() {
  try {
    return easymidi.getInputs().map((name) => ({
      id: name,
      name,
      manufacturer: undefined,
      state: 'connected',
    }))
  } catch {
    return []
  }
}

function getNativeMidiState() {
  const inputs = midiNativeEnabled ? listNativeMidiInputs() : []
  const outputsCount = (() => {
    if (!midiNativeEnabled) {
      return 0
    }

    try {
      return easymidi.getOutputs().length
    } catch {
      return 0
    }
  })()

  return {
    available: true,
    permission: 'granted',
    inputs,
    outputsCount,
    selectedInputId: midiNativeSelectedInputId || '',
    enabled: midiNativeEnabled,
    lastMessage: midiNativeLastMessage,
    lastNotice:
      inputs.length > 0
        ? midiNativeSelectedInputId
          ? 'Controlador MIDI conectado pelo backend nativo.'
          : 'Entradas MIDI detectadas pelo backend nativo.'
        : 'Nenhuma entrada MIDI foi encontrada pelo backend nativo.',
  }
}

function broadcastNativeMidiState() {
  const state = getNativeMidiState()

  if (mainAppWindow && !mainAppWindow.isDestroyed()) {
    mainAppWindow.webContents.send('midi:native-state', state)
  }

  return state
}

function broadcastNativeMidiMessage(message) {
  midiNativeLastMessage = message

  if (mainAppWindow && !mainAppWindow.isDestroyed()) {
    mainAppWindow.webContents.send('midi:native-message', message)
  }
}

function closeNativeMidiInput() {
  if (!midiNativeInput) {
    return
  }

  try {
    midiNativeInput.removeAllListeners()
    midiNativeInput.close()
  } catch {
    // Ignore teardown issues while switching inputs.
  }

  midiNativeInput = null
}

function normalizeNativeMidiValue(value, maxValue = 127) {
  const numericValue = Number(value)

  if (!Number.isFinite(numericValue)) {
    return 0
  }

  return Math.min(1, Math.max(0, numericValue / maxValue))
}

function createNativeMidiMessageFromEasymidi(targetInput, params) {
  if (!params || typeof params !== 'object') {
    return null
  }

  const rawType = typeof params._type === 'string' ? params._type : ''
  const channel = Number.isFinite(Number(params.channel)) ? Number(params.channel) + 1 : 1
  const timestamp = Date.now()
  const baseMessage = {
    inputId: targetInput.id,
    inputName: targetInput.name,
    channel,
    rawData: [],
    timestamp,
  }

  switch (rawType) {
    case 'noteon':
      return {
        ...baseMessage,
        type: Number(params.velocity) > 0 ? 'noteOn' : 'noteOff',
        note: Number(params.note),
        velocity: Number(params.velocity),
        value: Number(params.velocity),
        normalizedValue: normalizeNativeMidiValue(params.velocity),
      }
    case 'noteoff':
      return {
        ...baseMessage,
        type: 'noteOff',
        note: Number(params.note),
        velocity: Number(params.velocity),
        value: Number(params.velocity),
        normalizedValue: normalizeNativeMidiValue(params.velocity),
      }
    case 'cc':
      return {
        ...baseMessage,
        type: 'controlChange',
        controller: Number(params.controller),
        value: Number(params.value),
        normalizedValue: normalizeNativeMidiValue(params.value),
      }
    case 'program':
      return {
        ...baseMessage,
        type: 'programChange',
        value: Number(params.number),
        normalizedValue: normalizeNativeMidiValue(params.number),
      }
    case 'pitch':
      return {
        ...baseMessage,
        type: 'pitchBend',
        value: Number(params.value),
        normalizedValue: normalizeNativeMidiValue(params.value, 16383),
      }
    case 'poly aftertouch':
      return {
        ...baseMessage,
        type: 'unknown',
        note: Number(params.note),
        value: Number(params.pressure),
        normalizedValue: normalizeNativeMidiValue(params.pressure),
      }
    case 'channel aftertouch':
      return {
        ...baseMessage,
        type: 'unknown',
        value: Number(params.pressure),
        normalizedValue: normalizeNativeMidiValue(params.pressure),
      }
    default:
      return null
  }
}

function openNativeMidiInput(preferredInputId = '') {
  closeNativeMidiInput()

  if (!midiNativeEnabled) {
    midiNativeSelectedInputId = ''
    return broadcastNativeMidiState()
  }

  const inputs = listNativeMidiInputs()
  const targetInput = inputs.find((input) => input.id === preferredInputId) ?? inputs[0]

  if (!targetInput) {
    midiNativeSelectedInputId = ''
    return broadcastNativeMidiState()
  }

  try {
    const input = new easymidi.Input(targetInput.name)
    midiNativeInput = input
    midiNativeSelectedInputId = targetInput.id

    input.on('message', (params) => {
      const message = createNativeMidiMessageFromEasymidi(targetInput, params)

      if (message) {
        broadcastNativeMidiMessage(message)
      }
    })
  } catch {
    midiNativeSelectedInputId = ''
  }

  return broadcastNativeMidiState()
}

function ensureNativeMidiPolling() {
  if (midiNativePollInterval !== null) {
    return
  }

  midiNativePollInterval = setInterval(() => {
    if (!midiNativeEnabled) {
      if (midiNativeLastInputsSignature !== '') {
        midiNativeLastInputsSignature = ''
        broadcastNativeMidiState()
      }
      return
    }

    const signature = listNativeMidiInputs()
      .map((input) => input.id)
      .join('||')

    if (signature === midiNativeLastInputsSignature) {
      return
    }

    midiNativeLastInputsSignature = signature

    openNativeMidiInput(midiNativeSelectedInputId)
  }, 1200)
}

function getMediaContentType(filePath) {
  const extension = path.extname(filePath).toLowerCase()
  const contentTypes = {
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.mp4': 'video/mp4',
    '.m4v': 'video/x-m4v',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.avi': 'video/x-msvideo',
    '.mkv': 'video/x-matroska',
    '.mpeg': 'video/mpeg',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.svg': 'image/svg+xml',
  }

  return contentTypes[extension] ?? 'application/octet-stream'
}

function parseMediaByteRange(rangeHeader, fileSize) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader?.trim() ?? '')

  if (!match || fileSize <= 0) {
    return null
  }

  const [, rawStart, rawEnd] = match
  let start = rawStart ? Number(rawStart) : null
  let end = rawEnd ? Number(rawEnd) : null

  if (start === null) {
    const suffixLength = end
    if (!Number.isInteger(suffixLength) || suffixLength <= 0) {
      return null
    }

    start = Math.max(0, fileSize - suffixLength)
    end = fileSize - 1
  } else {
    if (!Number.isInteger(start) || start < 0 || start >= fileSize) {
      return null
    }

    end = end === null ? fileSize - 1 : Math.min(end, fileSize - 1)
  }

  if (!Number.isInteger(end) || end < start) {
    return null
  }

  return { start, end }
}

async function createAppMediaResponse(request, targetPath) {
  try {
    const stat = await fs.stat(targetPath)

    if (!stat.isFile()) {
      throw new Error('Not a file')
    }

    const rangeHeader = request.headers.get('range')
    const byteRange = rangeHeader ? parseMediaByteRange(rangeHeader, stat.size) : null
    const headers = {
      'accept-ranges': 'bytes',
      'content-type': getMediaContentType(targetPath),
    }

    if (rangeHeader && !byteRange) {
      return new Response(null, {
        status: 416,
        headers: {
          ...headers,
          'content-range': `bytes */${stat.size}`,
        },
      })
    }

    const start = byteRange?.start ?? 0
    const end = byteRange?.end ?? Math.max(0, stat.size - 1)
    const contentLength = stat.size > 0 ? end - start + 1 : 0

    headers['content-length'] = String(contentLength)

    if (byteRange) {
      headers['content-range'] = `bytes ${start}-${end}/${stat.size}`
    }

    const body = request.method === 'HEAD' || stat.size === 0
      ? null
      : Readable.toWeb(createReadStream(targetPath, { start, end }))

    return new Response(body, {
      status: byteRange ? 206 : 200,
      headers,
    })
  } catch {
    return new Response('Not found', {
      status: 404,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
      },
    })
  }
}

function registerAppProtocolHandler() {
  protocol.handle(APP_PROTOCOL, async (request) => {
    const requestUrl = new URL(request.url)
    let targetPath = ''

    if (requestUrl.hostname === APP_MEDIA_HOST) {
      const requestedPath = requestUrl.searchParams.get('path')?.trim() ?? ''
      targetPath = path.isAbsolute(requestedPath) ? requestedPath : ''
    } else {
      targetPath = resolveAppProtocolPath(request.url)
    }

    if (!targetPath) {
      return new Response('Not found', {
        status: 404,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
        },
      })
    }

    if (requestUrl.hostname === APP_MEDIA_HOST) {
      return createAppMediaResponse(request, targetPath)
    }

    return net.fetch(pathToFileURL(targetPath).href)
  })
}

function guardWebContentsNavigation(webContents) {
  if (!webContents || guardedWebContents.has(webContents)) {
    return
  }

  guardedWebContents.add(webContents)
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  webContents.on('will-navigate', (event, navigationUrl) => {
    if (!isInternalAppFileUrl(navigationUrl)) {
      event.preventDefault()
    }
  })
}

function isPrivateIpv4(address) {
  return /^10\./.test(address) || /^192\.168\./.test(address) || /^172\.(1[6-9]|2\d|3[0-1])\./.test(address)
}

function getLocalAccessInfoForUrl(currentUrl) {
  if (typeof currentUrl !== 'string' || !currentUrl.trim()) {
    return {
      status: 'error',
      message: 'Endereco local indisponivel no momento.',
    }
  }

  let parsedUrl

  try {
    parsedUrl = new URL(currentUrl)
  } catch {
    return {
      status: 'error',
      message: 'Endereco local indisponivel no momento.',
    }
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return {
      status: 'error',
      message: 'Esta versao do aplicativo nao esta exposta por um endereco localhost.',
    }
  }

  const port = parsedUrl.port || (parsedUrl.protocol === 'https:' ? '443' : '80')
  const protocol = parsedUrl.protocol
  const addresses = []
  const seen = new Set()

  function pushAddress(label, host) {
    const url = `${protocol}//${host}:${port}`

    if (seen.has(url)) {
      return
    }

    seen.add(url)
    addresses.push({ label, url })
  }

  pushAddress('Este computador', 'localhost')

  const interfaces = os.networkInterfaces()

  for (const networkEntries of Object.values(interfaces)) {
    for (const entry of networkEntries ?? []) {
      if (!entry || entry.family !== 'IPv4' || entry.internal || !isPrivateIpv4(entry.address)) {
        continue
      }

      pushAddress('Rede local', entry.address)
    }
  }

  return {
    status: 'success',
    currentUrl,
    addresses,
  }
}

function isSupportedAudioPath(filePath) {
  return SUPPORTED_EXTENSIONS.has(path.extname(filePath).toLowerCase())
}

async function collectAudioFilesFromPath(targetPath, bucket = []) {
  const stat = await fs.stat(targetPath)

  if (stat.isFile()) {
    if (isSupportedAudioPath(targetPath)) {
      bucket.push(await createAudioFileDescriptor(targetPath, stat))
    }

    return bucket
  }

  if (!stat.isDirectory()) {
    return bucket
  }

  const entries = await fs.readdir(targetPath, { withFileTypes: true })

  for (const entry of entries) {
    const entryPath = path.join(targetPath, entry.name)

    if (entry.isDirectory()) {
      await collectAudioFilesFromPath(entryPath, bucket)
      continue
    }

    if (entry.isFile() && isSupportedAudioPath(entryPath)) {
      bucket.push(await createAudioFileDescriptor(entryPath))
    }
  }

  return bucket
}

async function filterDirectoryPaths(targetPaths) {
  if (!Array.isArray(targetPaths)) {
    return []
  }

  const directoryPaths = []

  for (const targetPath of targetPaths) {
    if (typeof targetPath !== 'string' || targetPath.trim().length === 0) {
      continue
    }

    try {
      const normalizedPath = targetPath.trim()
      const stat = await fs.stat(normalizedPath)

      if (stat.isDirectory()) {
        directoryPaths.push(normalizedPath)
      }
    } catch {
      // Ignore invalid paths during drag/drop classification.
    }
  }

  return directoryPaths
}

async function createAudioFileDescriptor(filePath, knownStat) {
  const stat = knownStat ?? (await fs.stat(filePath))

  return {
    path: filePath,
    name: path.basename(filePath),
    size: stat.size,
    lastModified: Math.round(stat.mtimeMs),
    objectUrl: getAppMediaUrl(filePath),
  }
}

async function restoreAudioFiles(candidates) {
  if (!Array.isArray(candidates)) {
    return []
  }

  const restoredFiles = []

  for (const candidate of candidates) {
    const filePath = typeof candidate?.path === 'string' ? candidate.path.trim() : ''

    if (!filePath || !isSupportedAudioPath(filePath) || !(await pathExists(filePath))) {
      continue
    }

    restoredFiles.push(await createAudioFileDescriptor(filePath))
  }

  return restoredFiles
}

async function findRenamedAudioFile(candidate) {
  const originalPath = typeof candidate?.path === 'string' ? candidate.path.trim() : ''
  const originalSize = typeof candidate?.size === 'number' && Number.isFinite(candidate.size) ? candidate.size : null
  const originalLastModified =
    typeof candidate?.lastModified === 'number' && Number.isFinite(candidate.lastModified) ? candidate.lastModified : null

  if (!originalPath || originalSize === null || originalLastModified === null) {
    return null
  }

  const parentDirectory = path.dirname(originalPath)

  if (!(await pathExists(parentDirectory))) {
    return null
  }

  let entries = []

  try {
    entries = await fs.readdir(parentDirectory, { withFileTypes: true })
  } catch {
    return null
  }

  const matches = []

  for (const entry of entries) {
    if (!entry.isFile()) {
      continue
    }

    const entryPath = path.join(parentDirectory, entry.name)

    if (!isSupportedAudioPath(entryPath)) {
      continue
    }

    try {
      const stat = await fs.stat(entryPath)

      if (stat.size !== originalSize || Math.round(stat.mtimeMs) !== originalLastModified) {
        continue
      }

      matches.push({
        path: entryPath,
        stat,
      })
    } catch {
      // Ignore transient stat failures while scanning nearby files.
    }
  }

  if (matches.length === 0) {
    return null
  }

  matches.sort((left, right) => left.path.localeCompare(right.path, undefined, { sensitivity: 'base' }))
  return createAudioFileDescriptor(matches[0].path, matches[0].stat)
}

async function refreshAudioFiles(candidates) {
  if (!Array.isArray(candidates)) {
    return []
  }

  const refreshedFiles = []

  for (const candidate of candidates) {
    const sourcePath = typeof candidate?.path === 'string' ? candidate.path.trim() : ''

    if (!sourcePath || !isSupportedAudioPath(sourcePath)) {
      continue
    }

    if (await pathExists(sourcePath)) {
      refreshedFiles.push({
        ...(await createAudioFileDescriptor(sourcePath)),
        sourcePath,
      })
      continue
    }

    const renamedDescriptor = await findRenamedAudioFile(candidate)

    if (!renamedDescriptor) {
      continue
    }

    refreshedFiles.push({
      ...renamedDescriptor,
      sourcePath,
    })
  }

  return refreshedFiles
}

function getStateFilePath() {
  return path.join(app.getPath('userData'), PLAYER_STATE_FILE)
}

function sanitizeFileSegment(value, fallback) {
  const sanitizedValue = String(value ?? '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')

  return sanitizedValue || fallback
}

function getFileStorageKey(name, size, lastModified) {
  return `${name}::${size}::${lastModified}`
}

async function pathExists(targetPath) {
  try {
    await fs.stat(targetPath)
    return true
  } catch {
    return false
  }
}

async function readPlayerState() {
  try {
    const rawState = await fs.readFile(getStateFilePath(), 'utf8')
    return JSON.parse(rawState)
  } catch {
    return null
  }
}

async function isStartupProjectorBlackoutEnabled() {
  const state = await readPlayerState()
  return typeof state?.startupProjectorBlackoutEnabled === 'boolean' ? state.startupProjectorBlackoutEnabled : true
}

function normalizeInterfaceZoomPercent(value) {
  return INTERFACE_ZOOM_PRESETS.includes(value) ? value : DEFAULT_INTERFACE_ZOOM_PERCENT
}

function getInterfaceZoomFactorFromPercent(zoomPercent) {
  return normalizeInterfaceZoomPercent(zoomPercent) / 100
}

function getInterfaceZoomPercentFromFactor(zoomFactor) {
  const safeFactor = Number.isFinite(zoomFactor) && zoomFactor > 0 ? zoomFactor : 1
  const targetPercent = Math.round(safeFactor * 100)
  return INTERFACE_ZOOM_PRESETS.reduce((closest, current) =>
    Math.abs(current - targetPercent) < Math.abs(closest - targetPercent) ? current : closest,
  DEFAULT_INTERFACE_ZOOM_PERCENT)
}

async function getStartupInterfaceZoomPercent() {
  const state = await readPlayerState()
  return normalizeInterfaceZoomPercent(typeof state?.interfaceZoomPercent === 'number' ? state.interfaceZoomPercent : DEFAULT_INTERFACE_ZOOM_PERCENT)
}

function getWindowInterfaceZoom(browserWindow) {
  if (!browserWindow || browserWindow.isDestroyed()) {
    return DEFAULT_INTERFACE_ZOOM_PERCENT
  }

  return getInterfaceZoomPercentFromFactor(browserWindow.webContents.getZoomFactor())
}

function applyWindowInterfaceZoom(browserWindow, zoomPercent) {
  if (!browserWindow || browserWindow.isDestroyed()) {
    return DEFAULT_INTERFACE_ZOOM_PERCENT
  }

  const normalizedZoomPercent = normalizeInterfaceZoomPercent(zoomPercent)
  browserWindow.webContents.setZoomFactor(getInterfaceZoomFactorFromPercent(normalizedZoomPercent))
  return normalizedZoomPercent
}

function getMainWindowInterfaceZoom() {
  return getWindowInterfaceZoom(mainAppWindow)
}

function setMainWindowInterfaceZoom(zoomPercent) {
  return applyWindowInterfaceZoom(mainAppWindow, zoomPercent)
}

function resetMainWindowInterfaceZoom() {
  return setMainWindowInterfaceZoom(DEFAULT_INTERFACE_ZOOM_PERCENT)
}

async function writePlayerState(state) {
  const stateFilePath = getStateFilePath()
  await fs.mkdir(path.dirname(stateFilePath), { recursive: true })
  await fs.writeFile(stateFilePath, JSON.stringify(state, null, 2), 'utf8')
  return true
}

async function selectDirectory(title, browserWindow) {
  if (process.platform === 'win32') {
    try {
      const folderTreeResult = await showFolderTreeDialog()

      if (folderTreeResult.status === 'selected') {
        return folderTreeResult.path
      }

      if (folderTreeResult.status === 'cancelled') {
        return ''
      }
    } catch {
      // Fall back to Electron's native dialog only if the Windows tree picker fails.
    }
  }

  const result = await dialog.showOpenDialog(browserWindow ?? undefined, {
    title,
    properties: ['openDirectory'],
  })

  if (result.canceled || result.filePaths.length === 0) {
    return ''
  }

  return result.filePaths[0]
}

async function showMissingAudioDialog(browserWindow, itemName, detail) {
  return new Promise((resolve) => {
    const promptWindow = new BrowserWindow({
      width: 760,
      height: 270,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      show: false,
      frame: false,
      transparent: true,
      modal: Boolean(browserWindow),
      parent: browserWindow ?? undefined,
      autoHideMenuBar: true,
      backgroundColor: '#00000000',
      skipTaskbar: true,
      webPreferences: {
        contextIsolation: false,
        nodeIntegration: true,
        devTools: false,
      },
    })

    let didResolve = false

    const finalize = (action) => {
      if (didResolve) {
        return
      }

      didResolve = true
      ipcMain.removeListener('missing-audio-dialog:response', handleResponse)
      resolve(action)
    }

    const handleResponse = (event, action) => {
      if (event.sender !== promptWindow.webContents) {
        return
      }

      finalize(action === 'locate' || action === 'identify-folder' ? action : 'cancel')

      if (!promptWindow.isDestroyed()) {
        promptWindow.close()
      }
    }

    ipcMain.on('missing-audio-dialog:response', handleResponse)

    promptWindow.once('ready-to-show', () => {
      promptWindow.show()
      promptWindow.focus()
    })

    promptWindow.on('closed', () => {
      finalize('cancel')
    })

    void promptWindow
      .loadFile(path.join(__dirname, 'missing-audio-dialog.html'), {
        query: {
          itemName,
          detail,
        },
      })
      .catch(() => {
        finalize('cancel')

        if (!promptWindow.isDestroyed()) {
          promptWindow.destroy()
        }
      })
  })
}

async function loadAudioDescriptorsFromDirectory(targetDirectory) {
  const externalFiles = await collectAudioFilesFromPath(targetDirectory)
  const descriptorsByStorageKey = new Map(externalFiles.map((file) => [getFileStorageKey(file.name, file.size, file.lastModified), file]))
  const descriptorsByName = new Map()

  for (const file of externalFiles) {
    const bucket = descriptorsByName.get(file.name) ?? []
    bucket.push(file)
    descriptorsByName.set(file.name, bucket)
  }

  return {
    descriptorsByStorageKey,
    descriptorsByName,
  }
}

async function promptToLocateAudioFile(browserWindow, itemName, detail, defaultPath) {
  const confirmation = await showMissingAudioDialog(browserWindow, itemName, detail)

  if (confirmation === 'identify-folder') {
    const selectedDirectory = await selectDirectory('Identificar pasta das mídias da playlist', browserWindow)

    if (!selectedDirectory) {
      return { status: 'cancelled' }
    }

    return {
      status: 'directory',
      directoryPath: selectedDirectory,
    }
  }

  if (confirmation !== 'locate') {
    return { status: 'cancelled' }
  }

  const result = await dialog.showOpenDialog(browserWindow ?? undefined, {
    title: `Localizar "${itemName}"`,
    defaultPath,
    filters: [{ name: 'Mídias compatíveis', extensions: PLAYLIST_MEDIA_EXTENSIONS }],
    properties: ['openFile'],
  })

  if (result.canceled || result.filePaths.length === 0) {
    return { status: 'cancelled' }
  }

  const selectedPath = result.filePaths[0]

  if (!isSupportedAudioPath(selectedPath)) {
    return {
      status: 'error',
      message: `O arquivo selecionado para "${itemName}" não possui um formato suportado.`,
    }
  }

  return {
    status: 'selected',
    descriptor: await createAudioFileDescriptor(selectedPath),
  }
}

function registerLocatedAudioDescriptor(storageKey, descriptor, descriptorsByStorageKey, descriptorsByName) {
  if (!descriptor) {
    return
  }

  if (storageKey && descriptorsByStorageKey) {
    descriptorsByStorageKey.set(storageKey, descriptor)
  }

  if (descriptor.name && descriptorsByName) {
    const nextDescriptors = descriptorsByName.get(descriptor.name) ?? []
    nextDescriptors.unshift(descriptor)
    descriptorsByName.set(descriptor.name, nextDescriptors)
  }
}

function rewriteImportedPlaylistStateSnapshot(stateSnapshot, resolvedAssetsByStorageKey, resolvedAssetsByOriginalPath) {
  if (!stateSnapshot || typeof stateSnapshot !== 'object') {
    return null
  }

  const clonedState = JSON.parse(JSON.stringify(stateSnapshot))
  const mapPersistedKey = (value) => {
    if (typeof value !== 'string' || value.trim().length === 0) {
      return value
    }

    return resolvedAssetsByOriginalPath.get(value)?.path ?? value
  }
  const resolveDescriptorForPersistedFile = (fileState) => {
    if (!fileState || typeof fileState !== 'object') {
      return null
    }

    const expectedStorageKey =
      typeof fileState.name === 'string' &&
      typeof fileState.size === 'number' &&
      Number.isFinite(fileState.size) &&
      typeof fileState.lastModified === 'number' &&
      Number.isFinite(fileState.lastModified)
        ? getFileStorageKey(fileState.name, fileState.size, fileState.lastModified)
        : null

    return (
      (typeof fileState.path === 'string' ? resolvedAssetsByOriginalPath.get(fileState.path) : null) ??
      (expectedStorageKey ? resolvedAssetsByStorageKey.get(expectedStorageKey) : null) ??
      null
    )
  }

  if (Array.isArray(clonedState.playlistTabs)) {
    clonedState.playlistTabs = clonedState.playlistTabs.map((tab) => {
      if (!tab || typeof tab !== 'object') {
        return tab
      }

      const sessionItems = Array.isArray(tab.sessionItems)
        ? tab.sessionItems.map((item) => {
            const descriptor = resolveDescriptorForPersistedFile(item)

            return descriptor
              ? {
                  ...item,
                  path: descriptor.path,
                  name: descriptor.name,
                  size: descriptor.size,
                  lastModified: descriptor.lastModified,
                }
              : item
          })
        : tab.sessionItems
      const notesByItemKey =
        tab.notesByItemKey && typeof tab.notesByItemKey === 'object'
          ? Object.fromEntries(
              Object.entries(tab.notesByItemKey).map(([key, value]) => [mapPersistedKey(key), value]),
            )
          : tab.notesByItemKey
      const playlistOrder = Array.isArray(tab.playlistOrder) ? tab.playlistOrder.map(mapPersistedKey) : tab.playlistOrder

      return {
        ...tab,
        sessionItems,
        playlistOrder,
        notesByItemKey,
      }
    })
  }

  if (clonedState.tracks && typeof clonedState.tracks === 'object') {
    for (const trackId of ['A', 'B']) {
      if (clonedState.tracks[trackId] && typeof clonedState.tracks[trackId] === 'object') {
        clonedState.tracks[trackId].fileKey = mapPersistedKey(clonedState.tracks[trackId].fileKey)
      }
    }
  }

  if (clonedState.effects && Array.isArray(clonedState.effects.buttons)) {
    clonedState.effects.buttons = clonedState.effects.buttons.map((button) => {
      if (!button || typeof button !== 'object') {
        return button
      }

      const descriptor = typeof button.filePath === 'string' ? resolvedAssetsByOriginalPath.get(button.filePath) ?? null : null

      return descriptor
        ? {
            ...button,
            filePath: descriptor.path,
            fileName: descriptor.name,
            size: descriptor.size,
            lastModified: descriptor.lastModified,
          }
        : button
    })
  }

  return clonedState
}

function buildExportAudioFileName(item) {
  const originalExtension = path.extname(item.filePath || item.name).toLowerCase() || '.mp3'
  const baseName = sanitizeFileSegment(path.basename(item.name, path.extname(item.name)), 'audio')
  return `${baseName}${originalExtension}`
}

function normalizeTrackEndAction(action) {
  return action === 'next-on-a' || action === 'next-on-b' ? 'next-on-b' : action === 'playlist' ? 'playlist' : 'none'
}

function normalizePlaybackRate(playbackRate) {
  return playbackRate === 0.25 || playbackRate === 0.5 || playbackRate === 2 || playbackRate === 4 ? playbackRate : 1
}

function normalizeImportedTrackState(track) {
  return {
    loadedItemId: typeof track?.loadedItemId === 'string' ? track.loadedItemId : null,
    volume:
      typeof track?.volume === 'number' && Number.isFinite(track.volume)
        ? Math.min(1, Math.max(0, track.volume))
        : 0.8,
    playbackRate: normalizePlaybackRate(track?.playbackRate),
    repeatEnabled: Boolean(track?.repeatEnabled),
    endAction: normalizeTrackEndAction(track?.endAction),
  }
}

async function exportPlaylistPackage(browserWindow, request) {
  try {
    if (!request || typeof request !== 'object') {
      return { status: 'error', message: 'Dados da playlist inválidos.' }
    }

    const playlistName = sanitizeFileSegment(request.playlistName, 'Playlist')
    const audioMode = request.includeAudioFiles === false ? 'external' : 'bundled'
    const selectedDirectory = await selectDirectory('Selecionar destino da playlist', browserWindow)

    if (!selectedDirectory) {
      return { status: 'cancelled' }
    }

    const exportRootPath = audioMode === 'bundled' ? path.join(selectedDirectory, playlistName) : selectedDirectory
    const externalManifestPath = path.join(selectedDirectory, 'playlist.json')

    if (audioMode === 'bundled' && (await pathExists(exportRootPath))) {
      const confirmation = await dialog.showMessageBox(browserWindow ?? undefined, {
        type: 'warning',
        buttons: ['Sobrescrever', 'Cancelar'],
        defaultId: 1,
        cancelId: 1,
        title: 'Sobrescrever playlist',
        message: `A pasta "${playlistName}" já existe.`,
        detail: 'Se continuar, o conteúdo exportado anteriormente será substituído.',
      })

      if (confirmation.response !== 0) {
        return { status: 'cancelled' }
      }
    }

    if (audioMode === 'external' && (await pathExists(externalManifestPath))) {
      const confirmation = await dialog.showMessageBox(browserWindow ?? undefined, {
        type: 'warning',
        buttons: ['Sobrescrever', 'Cancelar'],
        defaultId: 1,
        cancelId: 1,
        title: 'Sobrescrever playlist',
        message: 'Já existe um arquivo "playlist.json" nessa pasta.',
        detail: 'Se continuar, o arquivo atual será substituído pelo novo estado salvo da playlist.',
      })

      if (confirmation.response !== 0) {
        return { status: 'cancelled' }
      }
    }

    return writePlaylistPackage(exportRootPath, {
      ...request,
      playlistName,
    })
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'Não foi possível salvar a playlist.',
    }
  }
}

async function writePlaylistPackage(exportRootPath, request) {
  try {
    if (!request || typeof request !== 'object') {
      return { status: 'error', message: 'Dados da playlist inválidos.' }
    }

    const playlistName = sanitizeFileSegment(request.playlistName, 'Playlist')
    const audioMode = request.includeAudioFiles === false ? 'external' : 'bundled'
    const items = Array.isArray(request.items) ? request.items : []
    const assets = Array.isArray(request.assets) && request.assets.length > 0 ? request.assets : items

    if (assets.length === 0) {
      return { status: 'error', message: 'Nenhuma mídia para exportar.' }
    }
    const exportAudioPath = path.join(exportRootPath, 'audio')
    const manifestPath = path.join(exportRootPath, 'playlist.json')

    if (audioMode === 'bundled') {
      await fs.rm(exportRootPath, { recursive: true, force: true })
      await fs.mkdir(exportRootPath, { recursive: true })
    } else {
      await fs.mkdir(exportRootPath, { recursive: true })
    }

    if (audioMode === 'bundled') {
      await fs.mkdir(exportAudioPath, { recursive: true })
    }

    const copiedAudioByStorageKey = new Map()
    const usedAudioRelativePaths = new Map()
    const manifestItems = []

    for (const item of assets) {
      if (!item || typeof item !== 'object' || typeof item.filePath !== 'string' || item.filePath.trim().length === 0) {
        return { status: 'error', message: 'Uma ou mais mídias não possuem caminho de arquivo válido.' }
      }

      let audioRelativePath = copiedAudioByStorageKey.get(item.storageKey)

      if (audioMode === 'bundled' && !audioRelativePath) {
        const exportedFileName = buildExportAudioFileName(item)
        const targetAudioPath = path.join(exportAudioPath, exportedFileName)
        const nextAudioRelativePath = path.posix.join('audio', exportedFileName)
        const existingStorageKey = usedAudioRelativePaths.get(nextAudioRelativePath)

        if (existingStorageKey && existingStorageKey !== item.storageKey) {
          return {
            status: 'error',
            message: `Há mídias diferentes com o mesmo nome de arquivo: "${item.name}". Renomeie uma delas antes de exportar.`,
          }
        }

        await fs.copyFile(item.filePath, targetAudioPath)
        audioRelativePath = nextAudioRelativePath
        copiedAudioByStorageKey.set(item.storageKey, audioRelativePath)
        usedAudioRelativePaths.set(audioRelativePath, item.storageKey)
      }

      manifestItems.push({
        id: item.id,
        storageKey: item.storageKey,
        name: item.name,
        notes: typeof item.notes === 'string' ? item.notes : '',
        filePath: item.filePath,
        size: item.size,
        lastModified: item.lastModified,
        audioRelativePath: audioMode === 'bundled' ? audioRelativePath : null,
      })
    }

    const manifest = {
      version: EXPORTED_PLAYLIST_VERSION,
      playlistName,
      audioMode,
      exportedAt: new Date().toISOString(),
      items: manifestItems,
      assets: manifestItems,
      tracks: request.tracks,
      crossfadeSeconds: request.crossfadeSeconds,
      stateSnapshot: request.stateSnapshot && typeof request.stateSnapshot === 'object' ? request.stateSnapshot : null,
    }

    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8')
    return {
      status: 'success',
      exportPath: exportRootPath,
      playlistName,
      audioMode,
    }
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'Não foi possível salvar a playlist.',
    }
  }
}

async function savePlaylistPackageToPath(packagePath, request) {
  if (typeof packagePath !== 'string' || packagePath.trim().length === 0) {
    return {
      status: 'error',
      message: 'Caminho de salvamento inválido.',
    }
  }

  return writePlaylistPackage(packagePath, request)
}

async function importPlaylistPackage(browserWindow) {
  try {
    const selectedDirectory = await selectDirectory('Selecionar playlist salva', browserWindow)

    if (!selectedDirectory) {
      return { status: 'cancelled' }
    }

    const manifestPath = path.join(selectedDirectory, 'playlist.json')

    if (!(await pathExists(manifestPath))) {
      return { status: 'error', message: 'A pasta escolhida não contém um arquivo playlist.json.' }
    }

    const rawManifest = await fs.readFile(manifestPath, 'utf8')
    const manifest = JSON.parse(rawManifest)
    const manifestItems = Array.isArray(manifest?.items) ? manifest.items : []
    const manifestAssets = Array.isArray(manifest?.assets) && manifest.assets.length > 0 ? manifest.assets : manifestItems
    const audioMode = manifest?.audioMode === 'external' ? 'external' : 'bundled'

    if (manifest?.version !== EXPORTED_PLAYLIST_VERSION || manifestAssets.length === 0) {
      return { status: 'error', message: 'Este pacote de playlist não é válido ou está vazio.' }
    }

    const importedItems = []
    const resolvedAssetsByStorageKey = new Map()
    const resolvedAssetsByOriginalPath = new Map()
    let externalDescriptorsByStorageKey = null
    let externalDescriptorsByName = null
    let audioDirectory = ''
    const manuallyLocatedDescriptorsByStorageKey = new Map()

    async function loadExternalFilesFromDirectory() {
      if (externalDescriptorsByStorageKey && externalDescriptorsByName) {
        return true
      }

      audioDirectory = await selectDirectory('Selecionar pasta onde estão as mídias da playlist', browserWindow)

      if (!audioDirectory) {
        return false
      }

      const descriptorMaps = await loadAudioDescriptorsFromDirectory(audioDirectory)
      externalDescriptorsByStorageKey = descriptorMaps.descriptorsByStorageKey
      externalDescriptorsByName = descriptorMaps.descriptorsByName

      return true
    }

    for (const item of manifestAssets) {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof item.id !== 'string' ||
        typeof item.storageKey !== 'string' ||
        typeof item.name !== 'string'
      ) {
        return { status: 'error', message: 'O arquivo playlist.json está com itens inválidos.' }
      }

      let descriptor = null

      if (audioMode === 'bundled') {
        descriptor =
          manuallyLocatedDescriptorsByStorageKey.get(item.storageKey) ??
          externalDescriptorsByStorageKey?.get(item.storageKey) ??
          (typeof item.name === 'string' ? externalDescriptorsByName?.get(item.name)?.[0] ?? null : null)

        const resolvedAudioPath =
          typeof item.audioRelativePath === 'string' && item.audioRelativePath.trim().length > 0
            ? path.resolve(selectedDirectory, item.audioRelativePath)
            : ''

        if (!descriptor && (!resolvedAudioPath || !(await pathExists(resolvedAudioPath)))) {
          while (!descriptor) {
            const locatedAudio = await promptToLocateAudioFile(
              browserWindow,
              item.name,
              'Este arquivo está ausente no pacote salvo. Deseja localizar a mídia manualmente ou identificar uma pasta para tentar encontrar os próximos arquivos automaticamente?',
              resolvedAudioPath ? path.dirname(resolvedAudioPath) : audioDirectory || selectedDirectory,
            )

            if (locatedAudio.status === 'cancelled') {
              return { status: 'cancelled' }
            }

            if (locatedAudio.status === 'error') {
              return {
                status: 'error',
                message: locatedAudio.message,
              }
            }

            if (locatedAudio.status === 'directory') {
              audioDirectory = locatedAudio.directoryPath
              const descriptorMaps = await loadAudioDescriptorsFromDirectory(audioDirectory)
              externalDescriptorsByStorageKey = descriptorMaps.descriptorsByStorageKey
              externalDescriptorsByName = descriptorMaps.descriptorsByName
              descriptor =
                externalDescriptorsByStorageKey.get(item.storageKey) ??
                (typeof item.name === 'string' ? externalDescriptorsByName.get(item.name)?.[0] ?? null : null)
              continue
            }

            descriptor = locatedAudio.descriptor
            manuallyLocatedDescriptorsByStorageKey.set(item.storageKey, descriptor)
          }
        }

        if (!descriptor && !isSupportedAudioPath(resolvedAudioPath)) {
          return {
            status: 'error',
            message: `A mídia "${item.name}" não possui um formato suportado.`,
          }
        }

        if (!descriptor) {
          descriptor = await createAudioFileDescriptor(resolvedAudioPath)
        }
      } else {
        descriptor =
          manuallyLocatedDescriptorsByStorageKey.get(item.storageKey) ?? null

        const originalFilePath = typeof item.filePath === 'string' && item.filePath.trim().length > 0 ? item.filePath.trim() : ''

        if (!descriptor && originalFilePath && isSupportedAudioPath(originalFilePath) && (await pathExists(originalFilePath))) {
          descriptor = await createAudioFileDescriptor(originalFilePath)
        }

        if (!descriptor) {
          const hasLoadedDirectory = await loadExternalFilesFromDirectory()

          if (!hasLoadedDirectory) {
            return { status: 'cancelled' }
          }
        }

        if (!descriptor) {
          descriptor =
            externalDescriptorsByStorageKey?.get(item.storageKey) ??
            (typeof item.name === 'string' ? externalDescriptorsByName?.get(item.name)?.[0] ?? null : null)
        }

        if (!descriptor) {
          while (!descriptor) {
            const locatedAudio = await promptToLocateAudioFile(
              browserWindow,
              item.name,
              'Esta mídia não foi encontrada. Deseja localizar o arquivo manualmente ou identificar uma pasta para tentar resolver os próximos itens automaticamente?',
              originalFilePath ? path.dirname(originalFilePath) : audioDirectory || selectedDirectory,
            )

            if (locatedAudio.status === 'cancelled') {
              return { status: 'cancelled' }
            }

            if (locatedAudio.status === 'error') {
              return {
                status: 'error',
                message: locatedAudio.message,
              }
            }

            if (locatedAudio.status === 'directory') {
              audioDirectory = locatedAudio.directoryPath
              const descriptorMaps = await loadAudioDescriptorsFromDirectory(audioDirectory)
              externalDescriptorsByStorageKey = descriptorMaps.descriptorsByStorageKey
              externalDescriptorsByName = descriptorMaps.descriptorsByName
              descriptor =
                externalDescriptorsByStorageKey.get(item.storageKey) ??
                (typeof item.name === 'string' ? externalDescriptorsByName.get(item.name)?.[0] ?? null : null)
              continue
            }

            descriptor = locatedAudio.descriptor
            manuallyLocatedDescriptorsByStorageKey.set(item.storageKey, descriptor)
            registerLocatedAudioDescriptor(
              item.storageKey,
              descriptor,
              externalDescriptorsByStorageKey,
              externalDescriptorsByName,
            )
          }
        }
      }

      resolvedAssetsByStorageKey.set(item.storageKey, descriptor)

      if (typeof item.filePath === 'string' && item.filePath.trim().length > 0) {
        resolvedAssetsByOriginalPath.set(item.filePath, descriptor)
      }
    }

    for (const item of manifestItems) {
      const descriptor = resolvedAssetsByStorageKey.get(item.storageKey)

      if (!descriptor) {
        return { status: 'error', message: `A mídia "${item.name}" não pôde ser restaurada.` }
      }

      importedItems.push({
        ...descriptor,
        importedId: item.id,
        importedStorageKey: item.storageKey,
        importedName: item.name,
        importedNotes: typeof item.notes === 'string' ? item.notes : '',
      })
    }

    const importedStateSnapshot = rewriteImportedPlaylistStateSnapshot(
      manifest?.stateSnapshot,
      resolvedAssetsByStorageKey,
      resolvedAssetsByOriginalPath,
    )

    return {
      status: 'success',
      playlistName:
        typeof manifest.playlistName === 'string' && manifest.playlistName.trim().length > 0
          ? manifest.playlistName
          : path.basename(selectedDirectory),
      packagePath: selectedDirectory,
      audioMode,
      items: importedItems,
      tracks: {
        A: normalizeImportedTrackState(manifest?.tracks?.A),
        B: normalizeImportedTrackState(manifest?.tracks?.B),
      },
      crossfadeSeconds:
        typeof manifest?.crossfadeSeconds === 'number' && Number.isFinite(manifest.crossfadeSeconds)
          ? manifest.crossfadeSeconds
          : DEFAULT_CROSSFADE_SECONDS,
      stateSnapshot: importedStateSnapshot,
    }
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'Não foi possível carregar a playlist salva.',
    }
  }
}

function setSplashProgress(splashWindow, value, status) {
  if (!splashWindow || splashWindow.isDestroyed()) {
    return
  }

  const progress = Math.max(0, Math.min(100, Number(value) || 0))
  const safeStatus = JSON.stringify(typeof status === 'string' ? status : '')

  void splashWindow.webContents
    .executeJavaScript(`window.setSplashProgress?.(${progress}, ${safeStatus})`, true)
    .catch(() => {})
}

function showSplashAuthentication(splashWindow) {
  if (!splashWindow || splashWindow.isDestroyed()) {
    return Promise.resolve(false)
  }

  return splashWindow.webContents.executeJavaScript('window.showAuthPanel?.()', true).catch(() => false)
}

function showSplashLoadingState(splashWindow) {
  if (!splashWindow || splashWindow.isDestroyed()) {
    return Promise.resolve(false)
  }

  return splashWindow.webContents.executeJavaScript('window.showLoadingPanel?.()', true).catch(() => false)
}

function waitForSplashAuthentication(splashWindow) {
  return new Promise((resolve) => {
    const handleAuthenticationAttempt = (event, rawPassword) => {
      if (!splashWindow || splashWindow.isDestroyed() || event.sender !== splashWindow.webContents) {
        return
      }

      const password = typeof rawPassword === 'string' ? rawPassword.trim() : ''
      const isApproved = password === SPLASH_ACCESS_PASSWORD

      void splashWindow.webContents
        .executeJavaScript(`window.handleAuthResult?.(${JSON.stringify(isApproved)})`, true)
        .catch(() => {})

      if (!isApproved) {
        return
      }

      cleanup()
      resolve(true)
    }

    const handleClosed = () => {
      cleanup()
      resolve(false)
    }

    function cleanup() {
      ipcMain.removeListener('splash:authenticate-attempt', handleAuthenticationAttempt)
      splashWindow.removeListener('closed', handleClosed)
    }

    ipcMain.on('splash:authenticate-attempt', handleAuthenticationAttempt)
    splashWindow.once('closed', handleClosed)
  })
}

function createSplashWindow() {
  const splashWindow = new BrowserWindow({
    icon: APP_ICON_PATH,
    width: 548,
    height: 452,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    movable: true,
    backgroundColor: '#00000000',
    autoHideMenuBar: true,
    skipTaskbar: false,
    webPreferences: {
      contextIsolation: false,
      nodeIntegration: true,
      devTools: false,
    },
  })

  splashWindow.once('ready-to-show', () => {
    splashWindow.show()
    splashWindow.focus()
    setSplashProgress(splashWindow, 14, 'Iniciando a interface...')
  })

  void splashWindow.loadFile(path.join(__dirname, 'splash.html'))

  return splashWindow
}

function registerSplashCacheRecovery(splashWindow) {
  let isClearingCache = false

  const handleClearCacheRequest = async (event) => {
    if (
      isClearingCache ||
      !splashWindow ||
      splashWindow.isDestroyed() ||
      event.sender !== splashWindow.webContents
    ) {
      return
    }

    isClearingCache = true

    try {
      if (mainAppWindow && !mainAppWindow.isDestroyed()) {
        mainAppWindow.destroy()
        mainAppWindow = null
      }

      await fs.rm(getStateFilePath(), { force: true })
      await session.defaultSession.clearCache()
      await session.defaultSession.clearStorageData()

      app.relaunch()
      app.exit(0)
    } catch (error) {
      isClearingCache = false
      splashWindow.webContents.send(
        'splash:clear-cache-error',
        error instanceof Error ? error.message : 'Não foi possível limpar o cache.',
      )
    }
  }

  const cleanup = () => {
    ipcMain.removeListener('splash:clear-cache-request', handleClearCacheRequest)
  }

  ipcMain.on('splash:clear-cache-request', handleClearCacheRequest)
  splashWindow.once('closed', cleanup)
}

function waitForRendererStartupReady(webContents, splashWindow) {
  return new Promise((resolve) => {
    const timeoutId = setTimeout(() => {
      cleanup()
      resolve(false)
    }, STARTUP_READY_TIMEOUT_MS)

    const handleReady = (event) => {
      if (event.sender !== webContents) {
        return
      }

      cleanup()
      resolve(true)
    }

    const handleProgress = (event, payload) => {
      if (event.sender !== webContents || !payload || typeof payload !== 'object') {
        return
      }

      setSplashProgress(splashWindow, payload.progress, payload.message)
    }

    function cleanup() {
      clearTimeout(timeoutId)
      ipcMain.removeListener('app:startup-ready', handleReady)
      ipcMain.removeListener('app:startup-progress', handleProgress)
    }

    ipcMain.on('app:startup-ready', handleReady)
    ipcMain.on('app:startup-progress', handleProgress)
  })
}

function toggleWindowFullscreen(targetWindow) {
  if (!targetWindow || targetWindow.isDestroyed()) {
    return false
  }

  const nextFullscreenState = !targetWindow.isFullScreen()
  targetWindow.setFullScreen(nextFullscreenState)
  return nextFullscreenState
}

function setWindowAlwaysOnTop(targetWindow, shouldStayOnTop) {
  if (!targetWindow || targetWindow.isDestroyed()) {
    return false
  }

  targetWindow.setAlwaysOnTop(Boolean(shouldStayOnTop), shouldStayOnTop ? 'screen-saver' : 'normal')
  return targetWindow.isAlwaysOnTop()
}

async function requestLumikitWebRemote(request) {
  if (!request || typeof request !== 'object') {
    return { status: 'error', message: 'Requisição inválida para o Lumikit.' }
  }

  const method = request.method === 'POST' ? 'POST' : 'GET'
  const timeoutMs = Number.isFinite(Number(request.timeoutMs))
    ? Math.min(10000, Math.max(500, Math.round(Number(request.timeoutMs))))
    : 1500

  let parsedUrl

  try {
    parsedUrl = new URL(String(request.url || '').trim())
  } catch {
    return { status: 'error', message: 'URL inválida para o Lumikit.' }
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return { status: 'error', message: 'URL inválida para o Lumikit.' }
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(parsedUrl.toString(), {
      method,
      signal: controller.signal,
    })

    return {
      status: 'success',
      statusCode: response.status,
      ok: response.ok,
    }
  } catch (error) {
    const timedOut = error && error.name === 'AbortError'

    return {
      status: 'error',
      message: timedOut ? 'Tempo limite ao enviar comando para o Lumikit.' : 'Não foi possível comunicar com o Lumikit.',
      timedOut,
    }
  } finally {
    clearTimeout(timeout)
  }
}

function getProjectionDisplays() {
  const primaryDisplayId = screen.getPrimaryDisplay().id

  return screen.getAllDisplays().map((display, index) => ({
    id: display.id,
    label: `Tela ${index + 1}`,
    isPrimary: display.id === primaryDisplayId,
    bounds: display.bounds,
    size: display.size,
    scaleFactor: display.scaleFactor,
  }))
}

function getProjectionDisplay(displayId) {
  const displays = screen.getAllDisplays()
  const requestedDisplay = displays.find((display) => display.id === displayId)

  return requestedDisplay ?? displays.find((display) => display.id !== screen.getPrimaryDisplay().id) ?? screen.getPrimaryDisplay()
}

function normalizeTextOverlaySettings(request) {
  const text = typeof request?.text === 'string' ? request.text.trim().slice(0, 500) : ''
  const normalizePercent = (value, fallback) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : fallback
  const normalizeColor = (value, fallback) => (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback)
  const normalizeFontSize = (value) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.min(96, Math.max(14, value)) : 32
  const normalizeTextAlign = (value) => (value === 'center' || value === 'right' || value === 'left' ? value : 'left')

  return {
    textEnabled: Boolean(request?.textEnabled) && text.length > 0,
    text,
    textX: normalizePercent(request?.textX, 50),
    textY: normalizePercent(request?.textY, 50),
    textWidth: normalizePercent(request?.textWidth, 24),
    textHeight: normalizePercent(request?.textHeight, 10),
    textFont: typeof request?.textFont === 'string' && request.textFont.trim() ? request.textFont.trim().slice(0, 80) : 'Poppins',
    textFontSize: normalizeFontSize(request?.textFontSize),
    textAlign: normalizeTextAlign(request?.textAlign),
    textBold: Boolean(request?.textBold),
    textItalic: Boolean(request?.textItalic),
    textUnderline: Boolean(request?.textUnderline),
    textColor: normalizeColor(request?.textColor, '#ffffff'),
    textBackgroundColor: normalizeColor(request?.textBackgroundColor, '#000000'),
    textOpacity:
      typeof request?.textOpacity === 'number' && Number.isFinite(request.textOpacity)
        ? Math.min(1, Math.max(0, request.textOpacity))
        : 0.72,
  }
}

function normalizeProjectionState(request) {
  const filePath = typeof request?.filePath === 'string' ? request.filePath.trim() : ''
  const objectUrl = typeof request?.objectUrl === 'string' ? request.objectUrl.trim() : ''
  const sourceUrl = filePath ? pathToFileURL(filePath).href : objectUrl
  const extension = path.extname(filePath || objectUrl).toLowerCase()

  if (!sourceUrl) {
    return null
  }

  return {
    sourceUrl,
    mediaKind: request?.mediaKind === 'image' || IMAGE_EXTENSIONS.has(extension) ? 'image' : 'video',
    name: typeof request?.name === 'string' ? request.name : '',
    currentTime:
      typeof request?.currentTime === 'number' && Number.isFinite(request.currentTime) ? Math.max(0, request.currentTime) : 0,
    isPlaying: Boolean(request?.isPlaying),
    isBlackout: Boolean(request?.isBlackout),
    isEnded: Boolean(request?.isEnded),
    muted: true,
    volume: 0,
    brightness:
      typeof request?.brightness === 'number' && Number.isFinite(request.brightness) ? Math.min(2, Math.max(0.4, request.brightness)) : 1,
    contrast:
      typeof request?.contrast === 'number' && Number.isFinite(request.contrast) ? Math.min(2, Math.max(0.4, request.contrast)) : 1,
    cropEnabled: Boolean(request?.cropEnabled),
    cropX: typeof request?.cropX === 'number' && Number.isFinite(request.cropX) ? Math.min(100, Math.max(0, request.cropX)) : 50,
    cropY: typeof request?.cropY === 'number' && Number.isFinite(request.cropY) ? Math.min(100, Math.max(0, request.cropY)) : 50,
    cropTop: typeof request?.cropTop === 'number' && Number.isFinite(request.cropTop) ? Math.min(100, Math.max(0, request.cropTop)) : 0,
    cropRight: typeof request?.cropRight === 'number' && Number.isFinite(request.cropRight) ? Math.min(100, Math.max(0, request.cropRight)) : 0,
    cropBottom: typeof request?.cropBottom === 'number' && Number.isFinite(request.cropBottom) ? Math.min(100, Math.max(0, request.cropBottom)) : 0,
    cropLeft: typeof request?.cropLeft === 'number' && Number.isFinite(request.cropLeft) ? Math.min(100, Math.max(0, request.cropLeft)) : 0,
    rotation:
      typeof request?.rotation === 'number' && Number.isFinite(request.rotation)
        ? ((Math.round(request.rotation / 90) * 90) % 360 + 360) % 360
        : 0,
    playbackRate:
      typeof request?.playbackRate === 'number' && Number.isFinite(request.playbackRate) ? Math.max(0.1, request.playbackRate) : 1,
    imageTransition: request?.imageTransition === 'fade' ? 'fade' : 'none',
    ...normalizeTextOverlaySettings(request),
  }
}

function normalizeVideoPreviewState(request) {
  const filePath = typeof request?.filePath === 'string' ? request.filePath.trim() : ''
  const objectUrl = typeof request?.objectUrl === 'string' ? request.objectUrl.trim() : ''
  const sourceUrl = filePath ? pathToFileURL(filePath).href : objectUrl
  const extension = path.extname(filePath || objectUrl).toLowerCase()

  if (!sourceUrl) {
    return null
  }

  return {
    sourceUrl,
    mediaKind: request?.mediaKind === 'image' || IMAGE_EXTENSIONS.has(extension) ? 'image' : 'video',
    itemId: typeof request?.itemId === 'string' ? request.itemId : null,
    playlistId: typeof request?.playlistId === 'string' ? request.playlistId : null,
    filePath,
    objectUrl,
    name: typeof request?.name === 'string' ? request.name : 'Preview do Vídeo',
  }
}

function sendProjectionState() {
  if (!projectorWindow || projectorWindow.isDestroyed() || !projectorState) {
    return false
  }

  projectorWindow.webContents.send('projector:state', projectorState)
  return true
}

function forceProjectorFullscreen(targetWindow, display) {
  if (!targetWindow || targetWindow.isDestroyed()) {
    return
  }

  targetWindow.setBounds(display.bounds)
  targetWindow.setFullScreen(true)
  targetWindow.setAlwaysOnTop(true, 'screen-saver')
  targetWindow.focus()
}

async function createProjectorWindow(display) {
  const bounds = display.bounds
  const nextWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    show: false,
    frame: false,
    kiosk: true,
    fullscreen: true,
    fullscreenable: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    autoHideMenuBar: true,
    backgroundColor: '#000000',
    webPreferences: {
      contextIsolation: false,
      nodeIntegration: true,
      devTools: false,
    },
  })

  nextWindow.once('ready-to-show', () => {
    if (!nextWindow.isDestroyed()) {
      forceProjectorFullscreen(nextWindow, display)
      nextWindow.show()
      forceProjectorFullscreen(nextWindow, display)
      if (projectorState) {
        nextWindow.webContents.send('projector:state', projectorState)
      }
    }
  })

  nextWindow.on('closed', () => {
    if (projectorWindow === nextWindow) {
      projectorWindow = null
      projectorDisplayId = null
      projectorState = null
    }
  })

  await nextWindow.loadFile(path.join(__dirname, 'projector.html'))
  forceProjectorFullscreen(nextWindow, display)
  if (!nextWindow.isDestroyed() && projectorState) {
    nextWindow.webContents.send('projector:state', projectorState)
  }
  return nextWindow
}

async function ensureIdleProjectionWindow(preferredDisplayId) {
  if (idleProjectionSuppressedForSession) {
    return
  }

  if (!(await isStartupProjectorBlackoutEnabled())) {
    return
  }

  if (projectorWindow && !projectorWindow.isDestroyed()) {
    return
  }

  if (projectorState) {
    return
  }

  const displays = getProjectionDisplays()
  const secondaryDisplays = displays.filter((display) => !display.isPrimary)

  if (secondaryDisplays.length === 0) {
    return
  }

  const targetDisplaySummary =
    (typeof preferredDisplayId === 'number' ? secondaryDisplays.find((display) => display.id === preferredDisplayId) : null) ??
    secondaryDisplays[0]

  if (!targetDisplaySummary) {
    return
  }

  const targetDisplay = getProjectionDisplay(targetDisplaySummary.id)
  projectorDisplayId = targetDisplay.id
  projectorWindow = await createProjectorWindow(targetDisplay)
}

async function openProjection(displayId, request) {
  const nextState = normalizeProjectionState(request)

  if (!nextState) {
    return { status: 'error', message: 'Nenhum vídeo válido foi enviado para projeção.' }
  }

  const display = getProjectionDisplay(displayId)
  projectorState = nextState

  if (projectorWindow && !projectorWindow.isDestroyed() && projectorDisplayId !== display.id) {
    projectorWindow.close()
  }

  if (!projectorWindow || projectorWindow.isDestroyed()) {
    projectorDisplayId = display.id
    projectorWindow = await createProjectorWindow(display)
  } else {
    projectorDisplayId = display.id
    forceProjectorFullscreen(projectorWindow, display)
    sendProjectionState()
  }

  return { status: 'active', displayId: projectorDisplayId }
}

function syncProjection(request) {
  if (!projectorWindow || projectorWindow.isDestroyed()) {
    projectorWindow = null
    projectorDisplayId = null
    projectorState = null
    return { status: 'closed' }
  }

  const nextState = normalizeProjectionState(request)

  if (!nextState) {
    if (idleProjectionSuppressedForSession) {
      return closeProjection()
    }

    projectorState = null
    projectorWindow.webContents.send('projector:state', null)
    return { status: 'active', displayId: projectorDisplayId }
  }

  projectorState = nextState
  sendProjectionState()
  return { status: 'active', displayId: projectorDisplayId }
}

function closeProjection() {
  if (projectorWindow && !projectorWindow.isDestroyed()) {
    projectorWindow.close()
  }

  projectorWindow = null
  projectorDisplayId = null
  projectorState = null
  return { status: 'closed' }
}

async function setIdleProjectionSuppressedForSession(suppressed) {
  idleProjectionSuppressedForSession = Boolean(suppressed)

  if (idleProjectionSuppressedForSession) {
    if (projectorWindow && !projectorWindow.isDestroyed() && !projectorState) {
      return closeProjection()
    }

    return projectorWindow && !projectorWindow.isDestroyed()
      ? { status: 'active', displayId: projectorDisplayId }
      : { status: 'closed' }
  }

  if (projectorWindow && !projectorWindow.isDestroyed()) {
    return { status: 'active', displayId: projectorDisplayId }
  }

  await ensureIdleProjectionWindow()

  return projectorWindow && !projectorWindow.isDestroyed()
    ? { status: 'active', displayId: projectorDisplayId }
    : { status: 'closed' }
}

async function openVideoPreview(request) {
  const nextState = normalizeVideoPreviewState(request)

  if (!nextState) {
    return { status: 'error', message: 'Nenhum vídeo válido foi enviado para preview.' }
  }

  videoPreviewState = nextState

  if (!videoPreviewWindow || videoPreviewWindow.isDestroyed()) {
    videoPreviewWindow = new BrowserWindow({
      title: 'Pré-Visualização da Mídia e Ajustes Prévios (Ainda sem áudio e sem exibição na segunda tela segundária)',
      icon: APP_ICON_PATH,
      width: 640,
      height: 390,
      minWidth: 420,
      minHeight: 260,
      show: false,
      frame: true,
      fullscreenable: false,
      autoHideMenuBar: true,
      backgroundColor: '#000000',
      webPreferences: {
        contextIsolation: false,
        nodeIntegration: true,
        devTools: false,
      },
    })

    videoPreviewWindow.once('ready-to-show', () => {
      if (!videoPreviewWindow || videoPreviewWindow.isDestroyed()) {
        return
      }

      videoPreviewWindow.maximize()
      videoPreviewWindow.show()
      videoPreviewWindow.focus()
      videoPreviewWindow.webContents.send('video-preview:state', videoPreviewState)
    })

    videoPreviewWindow.on('closed', () => {
      videoPreviewWindow = null
      videoPreviewState = null
    })

    await videoPreviewWindow.loadFile(path.join(__dirname, 'video-preview.html'))
  } else {
    videoPreviewWindow.maximize()
    videoPreviewWindow.show()
    videoPreviewWindow.focus()
    videoPreviewWindow.webContents.send('video-preview:state', videoPreviewState)
  }

  if (videoPreviewWindow && !videoPreviewWindow.isDestroyed() && videoPreviewState) {
    videoPreviewWindow.webContents.send('video-preview:state', videoPreviewState)
  }

  return { status: 'active' }
}

function closeVideoPreview() {
  if (videoPreviewWindow && !videoPreviewWindow.isDestroyed()) {
    videoPreviewWindow.close()
  }

  videoPreviewWindow = null
  videoPreviewState = null
  return { status: 'closed' }
}

async function sendVideoPreviewToPlayer(request) {
  if (!mainAppWindow || mainAppWindow.isDestroyed()) {
    return { status: 'error', message: 'A janela principal não está disponível.' }
  }

  const itemId = typeof request?.itemId === 'string' ? request.itemId : ''
  const projectionDisplayId =
    typeof request?.projectionDisplayId === 'number' && Number.isFinite(request.projectionDisplayId)
      ? request.projectionDisplayId
      : undefined
  const currentTime =
    typeof request?.currentTime === 'number' && Number.isFinite(request.currentTime) ? Math.max(0, request.currentTime) : 0
  const brightness =
    typeof request?.brightness === 'number' && Number.isFinite(request.brightness) ? Math.min(2, Math.max(0.4, request.brightness)) : 1
  const contrast =
    typeof request?.contrast === 'number' && Number.isFinite(request.contrast) ? Math.min(2, Math.max(0.4, request.contrast)) : 1
  const cropEnabled = Boolean(request?.cropEnabled)
  const cropX = typeof request?.cropX === 'number' && Number.isFinite(request.cropX) ? Math.min(100, Math.max(0, request.cropX)) : 50
  const cropY = typeof request?.cropY === 'number' && Number.isFinite(request.cropY) ? Math.min(100, Math.max(0, request.cropY)) : 50
  const cropTop = typeof request?.cropTop === 'number' && Number.isFinite(request.cropTop) ? Math.min(100, Math.max(0, request.cropTop)) : 0
  const cropRight = typeof request?.cropRight === 'number' && Number.isFinite(request.cropRight) ? Math.min(100, Math.max(0, request.cropRight)) : 0
  const cropBottom = typeof request?.cropBottom === 'number' && Number.isFinite(request.cropBottom) ? Math.min(100, Math.max(0, request.cropBottom)) : 0
  const cropLeft = typeof request?.cropLeft === 'number' && Number.isFinite(request.cropLeft) ? Math.min(100, Math.max(0, request.cropLeft)) : 0
  const rotation =
    typeof request?.rotation === 'number' && Number.isFinite(request.rotation)
      ? ((Math.round(request.rotation / 90) * 90) % 360 + 360) % 360
      : 0
  const textOverlay = normalizeTextOverlaySettings(request)

  if (!itemId) {
    return { status: 'error', message: 'Não foi possível identificar o vídeo na playlist.' }
  }

  if (typeof projectionDisplayId === 'number' && videoPreviewState) {
    const projectionResult = await openProjection(projectionDisplayId, {
      filePath: videoPreviewState.filePath ?? null,
      objectUrl: videoPreviewState.objectUrl ?? null,
      name: videoPreviewState.name,
      currentTime,
      isPlaying: true,
      playbackRate: 1,
      brightness,
      contrast,
      cropEnabled,
      cropX,
      cropY,
      cropTop,
      cropRight,
      cropBottom,
      cropLeft,
      rotation,
      ...textOverlay,
      mediaKind: videoPreviewState.mediaKind,
      muted: true,
      volume: 0,
      isBlackout: false,
      isEnded: false,
    })

    if (projectionResult.status === 'error') {
      return projectionResult
    }
  }

  mainAppWindow.webContents.send('video-preview:send-to-player', {
    itemId,
    playlistId: typeof request?.playlistId === 'string' ? request.playlistId : undefined,
    currentTime,
    brightness,
    contrast,
    cropEnabled,
    cropX,
    cropY,
    cropTop,
    cropRight,
    cropBottom,
    cropLeft,
    rotation,
    ...textOverlay,
    projectionDisplayId,
  })

  return { status: 'sent' }
}

async function createWindow() {
  const splashStartedAt = Date.now()
  const splashWindow = createSplashWindow()
  registerSplashCacheRecovery(splashWindow)
  await showSplashAuthentication(splashWindow)

  const authApproved = await waitForSplashAuthentication(splashWindow)

  if (!authApproved) {
    if (!splashWindow.isDestroyed()) {
      splashWindow.close()
    }

    app.quit()
    return
  }

  await showSplashLoadingState(splashWindow)
  setSplashProgress(splashWindow, 18, 'Autenticação concluída. Preparando a janela principal...')

  const mainWindow = new BrowserWindow({
    title: APP_WINDOW_TITLE,
    icon: APP_ICON_PATH,
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#0f1113',
    autoHideMenuBar: true,
    fullscreenable: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  })
  mainAppWindow = mainWindow
  setSplashProgress(splashWindow, 24, 'Lendo escala e preferências da interface...')
  applyWindowInterfaceZoom(mainWindow, await getStartupInterfaceZoomPercent())
  setSplashProgress(splashWindow, 28, 'Configurando permissões de áudio, vídeo e MIDI...')
  guardWebContentsNavigation(mainWindow.webContents)
  const isTrustedLocalPermissionRequest = (webContents, requestingOrigin = '') => {
    const isMainAppRequest = webContents === mainWindow.webContents
    const normalizedOrigin = typeof requestingOrigin === 'string' ? requestingOrigin.trim() : ''
    const currentUrl = typeof webContents?.getURL === 'function' ? webContents.getURL().trim() : ''
    const isDevOrigin = Boolean(
      DEV_SERVER_URL &&
        (normalizedOrigin.startsWith(DEV_SERVER_URL) || currentUrl.startsWith(DEV_SERVER_URL)),
    )
    const isLocalOrigin =
      isDevOrigin ||
      normalizedOrigin.length === 0 ||
      normalizedOrigin === 'null' ||
      normalizedOrigin === 'about:blank' ||
      normalizedOrigin.startsWith(`${APP_PROTOCOL}://`) ||
      normalizedOrigin.startsWith('file://') ||
      currentUrl.startsWith(`${APP_PROTOCOL}://`) ||
      currentUrl.startsWith('file://')
    return isMainAppRequest && isLocalOrigin
  }

  const applyPermissionPolicy = (permissionSession) => {
    permissionSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
      if (!isTrustedLocalPermissionRequest(webContents, requestingOrigin)) {
        return false
      }

      if (permission === 'midi') {
        return true
      }

      if (permission === 'midiSysex') {
        return false
      }

      return permission === 'speaker-selection' || permission === 'media' || permission === 'fullscreen'
    })

    permissionSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
      if (!isTrustedLocalPermissionRequest(webContents, details?.requestingOrigin)) {
        callback(false)
        return
      }

      if (permission === 'midiSysex') {
        callback(false)
        return
      }

      callback(permission === 'midi' || permission === 'speaker-selection' || permission === 'media' || permission === 'fullscreen')
    })
  }

  applyPermissionPolicy(session.defaultSession)
  applyPermissionPolicy(mainWindow.webContents.session)

  mainWindow.on('closed', () => {
    closeProjection()
    closeVideoPreview()

    if (mainAppWindow === mainWindow) {
      mainAppWindow = null
    }
  })

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      event.preventDefault()
      toggleWindowFullscreen(mainWindow)
    }
  })

  mainWindow.webContents.once('did-start-loading', () => {
    setSplashProgress(splashWindow, 32, 'Carregando os arquivos da interface...')
  })

  mainWindow.webContents.once('dom-ready', () => {
    setSplashProgress(splashWindow, 62, 'Estrutura visual carregada. Iniciando os componentes...')
  })

  mainWindow.webContents.once('did-finish-load', () => {
    setSplashProgress(splashWindow, 78, 'Componentes carregados. Restaurando a sessão anterior...')
  })

  const startupReadyPromise = waitForRendererStartupReady(mainWindow.webContents, splashWindow)
  mainWindow.maximize()
  await mainWindow.loadURL(DEV_SERVER_URL || getAppProtocolUrl('index.html'))
  await startupReadyPromise
  setSplashProgress(splashWindow, 100, 'Inicialização concluída. Pronto para uso.')

  const elapsed = Date.now() - splashStartedAt

  if (elapsed < SPLASH_MIN_DURATION_MS) {
    await new Promise((resolve) => {
      setTimeout(resolve, SPLASH_MIN_DURATION_MS - elapsed)
    })
  }

  if (!mainWindow.isDestroyed()) {
    await ensureIdleProjectionWindow()
    mainWindow.show()
    mainWindow.focus()
    dispatchExternalFolderDrop(pendingExternalFolderPath)
  }

  if (!splashWindow.isDestroyed()) {
    splashWindow.close()
  }
}

ipcMain.handle('audio:select-folder', async () => {
  const selectedPath = await selectDirectory('Selecionar pasta de músicas e vídeos')

  if (!selectedPath) {
    return []
  }

  return collectAudioFilesFromPath(selectedPath)
})

ipcMain.handle('audio:collect-from-path', async (_event, targetPath) => {
  if (typeof targetPath !== 'string' || targetPath.trim().length === 0) {
    return []
  }

  try {
    return await collectAudioFilesFromPath(targetPath.trim())
  } catch {
    return []
  }
})

ipcMain.handle('audio:filter-directory-paths', async (_event, targetPaths) => {
  return filterDirectoryPaths(targetPaths)
})

ipcMain.handle('audio:read-file', async (_event, filePath) => {
  if (!isSupportedAudioPath(filePath)) {
    throw new Error('Unsupported media file')
  }

  const buffer = await fs.readFile(filePath)
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
})

ipcMain.handle('audio:select-files', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Selecionar arquivos de mídia',
    filters: [{ name: 'Mídias compatíveis', extensions: PLAYLIST_MEDIA_EXTENSIONS }],
    properties: ['openFile', 'multiSelections'],
  })

  if (result.canceled) {
    return []
  }

  const files = result.filePaths.filter(isSupportedAudioPath)
  return Promise.all(files.map((filePath) => createAudioFileDescriptor(filePath)))
})

ipcMain.handle('audio:select-single-file', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Selecionar efeito sonoro',
    filters: [{ name: 'Audio', extensions: SOUND_EFFECT_AUDIO_EXTENSIONS }],
    properties: ['openFile'],
  })

  if (result.canceled || result.filePaths.length === 0) {
    return null
  }

  const selectedPath = result.filePaths[0]

  if (!isSupportedAudioPath(selectedPath)) {
    return null
  }

  return createAudioFileDescriptor(selectedPath)
})

ipcMain.handle('audio:restore-files', (_event, files) => restoreAudioFiles(files))
ipcMain.handle('audio:refresh-files', (_event, files) => refreshAudioFiles(files))

ipcMain.handle('player-state:read', readPlayerState)
ipcMain.handle('player-state:write', (_event, state) => writePlayerState(state))
ipcMain.handle('player-state:path', () => getStateFilePath())
ipcMain.handle('playlist:export', (event, request) =>
  exportPlaylistPackage(BrowserWindow.fromWebContents(event.sender), request),
)
ipcMain.handle('playlist:save-to-path', (_event, packagePath, request) => savePlaylistPackageToPath(packagePath, request))
ipcMain.handle('playlist:import', (event) => importPlaylistPackage(BrowserWindow.fromWebContents(event.sender)))
ipcMain.handle('window:toggle-fullscreen', (event) => toggleWindowFullscreen(BrowserWindow.fromWebContents(event.sender)))
ipcMain.handle('window:set-always-on-top', (event, shouldStayOnTop) =>
  setWindowAlwaysOnTop(BrowserWindow.fromWebContents(event.sender), shouldStayOnTop),
)
ipcMain.handle('window:get-interface-zoom', () => getMainWindowInterfaceZoom())
ipcMain.handle('window:set-interface-zoom', (_event, zoomPercent) => setMainWindowInterfaceZoom(zoomPercent))
ipcMain.handle('window:reset-interface-zoom', () => resetMainWindowInterfaceZoom())
ipcMain.handle('app:open-external-link', async (_event, rawUrl) => {
  if (typeof rawUrl !== 'string') {
    return false
  }

  try {
    const targetUrl = new URL(rawUrl)

    if (targetUrl.protocol !== 'https:') {
      return false
    }

    await shell.openExternal(targetUrl.toString())
    return true
  } catch {
    return false
  }
})
ipcMain.handle('projection:list-displays', getProjectionDisplays)
ipcMain.handle('projection:open', (_event, displayId, request) => openProjection(displayId, request))
ipcMain.handle('projection:sync', (_event, request) => syncProjection(request))
ipcMain.handle('projection:close', closeProjection)
ipcMain.handle('projection:set-idle-suppressed', (_event, suppressed) => setIdleProjectionSuppressedForSession(suppressed))
ipcMain.handle('video-preview:open', (_event, request) => openVideoPreview(request))
ipcMain.handle('video-preview:close', closeVideoPreview)
ipcMain.handle('video-preview:send-to-player', (_event, request) => sendVideoPreviewToPlayer(request))
ipcMain.handle('system-volume:get', getSystemVolume)
ipcMain.handle('system-volume:set', (_event, volume) => setSystemVolume(volume))
ipcMain.handle('system-volume:microphone-mode', () => setSystemVolume(10))
ipcMain.handle('audio:list-capture-endpoints', () => listCaptureEndpoints())
ipcMain.handle('lumikit:request', (_event, request) => requestLumikitWebRemote(request))
ipcMain.handle('app:get-local-access-info', (event) => getLocalAccessInfoForUrl(event.sender.getURL()))
ipcMain.handle('midi:native:get-state', () => broadcastNativeMidiState())
ipcMain.handle('midi:native:set-enabled', (_event, enabled, preferredInputId) => {
  midiNativeEnabled = Boolean(enabled)
  midiNativeLastInputsSignature = ''
  return openNativeMidiInput(typeof preferredInputId === 'string' ? preferredInputId.trim() : '')
})
ipcMain.handle('midi:native:refresh', (_event, preferredInputId) =>
  openNativeMidiInput(typeof preferredInputId === 'string' ? preferredInputId.trim() : midiNativeSelectedInputId),
)
ipcMain.handle('midi:native:select-input', (_event, inputId) =>
  openNativeMidiInput(typeof inputId === 'string' ? inputId.trim() : ''),
)

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  const launchArgumentIgnorePaths = [process.cwd(), app.getAppPath(), path.dirname(process.execPath)]
  pendingExternalFolderPath = getLaunchDirectoryPath(process.argv, launchArgumentIgnorePaths)

  app.on('web-contents-created', (_event, webContents) => {
    guardWebContentsNavigation(webContents)
  })

  app.on('second-instance', (_event, argv) => {
    const droppedDirectoryPath = getLaunchDirectoryPath(argv, launchArgumentIgnorePaths)

    if (mainAppWindow && !mainAppWindow.isDestroyed()) {
      if (mainAppWindow.isMinimized()) {
        mainAppWindow.restore()
      }

      mainAppWindow.show()
      mainAppWindow.focus()
    }

    dispatchExternalFolderDrop(droppedDirectoryPath)
  })

  app.whenReady().then(async () => {
    registerAppProtocolHandler()
    ensureNativeMidiPolling()
    midiNativeLastInputsSignature = ''
    await createWindow()
  })
}

app.on('before-quit', () => {
  if (midiNativePollInterval !== null) {
    clearInterval(midiNativePollInterval)
    midiNativePollInterval = null
  }

  closeNativeMidiInput()
  idleProjectionSuppressedForSession = false
  closeProjection()
  closeVideoPreview()
})

if (gotSingleInstanceLock) {
  app.whenReady().then(() => {
    screen.on('display-added', (_event, newDisplay) => {
      void ensureIdleProjectionWindow(newDisplay.id)
    })

    screen.on('display-removed', (_event, oldDisplay) => {
      if (oldDisplay.id === projectorDisplayId) {
        closeProjection()
      }
    })
  })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  if (gotSingleInstanceLock && BrowserWindow.getAllWindows().length === 0) {
    void createWindow()
  }
})
