import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { getFaderGain } from '../utils/masterFaderGain'
import './MicrophoneManagerPanel.css'
import comSomIcon from '../../assets/com-som.png'
import recIcon from '../../assets/rec.png'
import orelhaIcon from '../../assets/orelha.png'
import semSomIcon from '../../assets/sem-som.png'

interface MicrophoneManagerPanelProps {
  isVisible: boolean
}

interface MicrophoneChannel {
  deviceId: string
  label: string
  isAvailable: boolean
  customName: string | null
  volume: number
  isMuted: boolean
  isMonitoring: boolean
  level: number
  error: string | null
}

type NativeCaptureEndpoint = Awaited<ReturnType<Window['playerDesktop']['listCaptureEndpoints']>>[number]

interface MicrophoneRuntime {
  stream: MediaStream
  source: MediaStreamAudioSourceNode
  gain: GainNode
  analyser: AnalyserNode
  analyserData: Uint8Array
  isConnectedToDestination: boolean
}

type AccessState = 'idle' | 'requesting' | 'granted' | 'error' | 'unsupported'
const MAX_CARDS_PER_TAB = 5
const MICROPHONE_CARD_MIME = 'application/x-player-microphone-card'
const MICROPHONE_TAB_MIME = 'application/x-player-microphone-tab'

function getMediaDevices() {
  return typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined
}

function createDeviceLabel(input: MediaDeviceInfo, index: number) {
  return input.label.trim().length > 0 ? input.label : `Microfone ${index + 1}`
}

function normalizeDeviceLabel(label: string) {
  return label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
}

function isEndpointAvailable(endpoint: NativeCaptureEndpoint) {
  return endpoint.state === 'active'
}

function isBluetoothCaptureEndpoint(endpoint: NativeCaptureEndpoint) {
  const normalizedLabel = normalizeDeviceLabel(endpoint.label)
  const bluetoothIndicators = ['bluetooth', 'hands-free', 'headset', 'wireless', 'airpods', 'buds', 'earbuds']

  return bluetoothIndicators.some((indicator) => normalizedLabel.includes(indicator))
}

function isStereoMixChannel(channel: Pick<MicrophoneChannel, 'label'>) {
  const normalizedLabel = channel.label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

  return normalizedLabel.includes('mixagem') || normalizedLabel.includes('stereo mix')
}

function clampLevel(level: number) {
  return Math.min(1, Math.max(0, level))
}

function getLevelTone(level: number) {
  const percentage = Math.round(clampLevel(level) * 100)

  if (percentage >= 91) {
    return 'danger'
  }

  if (percentage >= 76) {
    return 'warning'
  }

  return 'safe'
}

function computeLevelFromAnalyser(analyser: AnalyserNode, analyserData: Uint8Array) {
  analyser.getByteTimeDomainData(analyserData as Uint8Array<ArrayBuffer>)

  let sum = 0
  for (let index = 0; index < analyserData.length; index += 1) {
    const normalized = (analyserData[index] - 128) / 128
    sum += normalized * normalized
  }

  const rms = Math.sqrt(sum / analyserData.length)
  return clampLevel(rms * 2.8)
}

export function MicrophoneManagerPanel({ isVisible }: MicrophoneManagerPanelProps) {
  const audioContextRef = useRef<AudioContext | null>(null)
  const runtimesRef = useRef<Record<string, MicrophoneRuntime>>({})
  const actionMenuRef = useRef<HTMLDivElement | null>(null)
  const actionMenuAnchorRef = useRef<HTMLDivElement | null>(null)
  const cardContextMenuRef = useRef<HTMLDivElement | null>(null)
  const renameInputRef = useRef<HTMLInputElement | null>(null)
  const [isEnabled, setIsEnabled] = useState(true)
  const [accessState, setAccessState] = useState<AccessState>('idle')
  const [channels, setChannels] = useState<MicrophoneChannel[]>([])
  const [isActionMenuOpen, setIsActionMenuOpen] = useState(false)
  const [cardContextMenu, setCardContextMenu] = useState<{ deviceId: string; x: number; y: number } | null>(null)
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null)
  const [draftCustomName, setDraftCustomName] = useState('')
  const [renameValidationMessage, setRenameValidationMessage] = useState('')
  const [activeTab, setActiveTab] = useState(0)
  const [tabOrder, setTabOrder] = useState([0, 1])
  const [channelTabIds, setChannelTabIds] = useState<[string[], string[]]>([[], []])
  const [dragSourceTabIndex, setDragSourceTabIndex] = useState<number | null>(null)
  const [dragTargetTabIndex, setDragTargetTabIndex] = useState<number | null>(null)
  const [dragSourceCardId, setDragSourceCardId] = useState<string | null>(null)
  const [dragSourceCardTabIndex, setDragSourceCardTabIndex] = useState<number | null>(null)
  const [dragTargetCardId, setDragTargetCardId] = useState<string | null>(null)

  const shouldShowTabs = true
  const channelsById = new Map(channels.map((channel) => [channel.deviceId, channel]))
  const stereoMixChannels = channels.filter(isStereoMixChannel)
  const channelPages = channelTabIds.map((tabIds) =>
    tabIds
      .map((deviceId) => channelsById.get(deviceId))
      .filter((channel): channel is MicrophoneChannel => {
        return Boolean(channel) && !isStereoMixChannel(channel as MicrophoneChannel)
      }),
  ) as [MicrophoneChannel[], MicrophoneChannel[]]
  const orderedChannelPages = [
    ...tabOrder.map((pageIndex) => channelPages[pageIndex] ?? []),
    ...(stereoMixChannels.length > 0 ? [stereoMixChannels] : []),
  ]
  const visibleChannels = orderedChannelPages[Math.min(activeTab, orderedChannelPages.length - 1)] ?? []

  useEffect(() => {
    if (activeTab > orderedChannelPages.length - 1) {
      setActiveTab(0)
    }
  }, [activeTab, orderedChannelPages.length])

  useEffect(() => {
    if (!shouldShowTabs) {
      setTabOrder([0, 1])
      setDragSourceTabIndex(null)
      setDragTargetTabIndex(null)
      setDragSourceCardId(null)
      setDragSourceCardTabIndex(null)
      setDragTargetCardId(null)
    }
  }, [shouldShowTabs])

  useEffect(() => {
    setChannelTabIds((current) => {
      const availableIds = new Set(channels.filter((channel) => !isStereoMixChannel(channel)).map((channel) => channel.deviceId))
      const previousTabs: [string[], string[]] = [
        current[0].filter((deviceId) => availableIds.has(deviceId)),
        current[1].filter((deviceId) => availableIds.has(deviceId)),
      ]
      const assignedIds = new Set([...previousTabs[0], ...previousTabs[1]])
      const nextTabs: [string[], string[]] = [[...previousTabs[0]], [...previousTabs[1]]]

      channels.forEach((channel) => {
        if (isStereoMixChannel(channel)) {
          return
        }

        if (assignedIds.has(channel.deviceId)) {
          return
        }

        const targetTabIndex = nextTabs[0].length < MAX_CARDS_PER_TAB ? 0 : 1
        nextTabs[targetTabIndex].push(channel.deviceId)
      })

      if (
        nextTabs[0].length === current[0].length &&
        nextTabs[1].length === current[1].length &&
        nextTabs[0].every((deviceId, index) => current[0][index] === deviceId) &&
        nextTabs[1].every((deviceId, index) => current[1][index] === deviceId)
      ) {
        return current
      }

      return nextTabs
    })
  }, [channels])

  useEffect(() => {
    if (!isActionMenuOpen) {
      return
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target
      if (!(target instanceof Node)) {
        return
      }

      if (actionMenuRef.current?.contains(target) || actionMenuAnchorRef.current?.contains(target)) {
        return
      }

      setIsActionMenuOpen(false)
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsActionMenuOpen(false)
      }
    }

    function handleViewportChange() {
      setIsActionMenuOpen(false)
    }

    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', handleViewportChange)
    window.addEventListener('scroll', handleViewportChange, true)

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleViewportChange)
      window.removeEventListener('scroll', handleViewportChange, true)
    }
  }, [isActionMenuOpen])

  useEffect(() => {
    if (!cardContextMenu) {
      return
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target
      if (!(target instanceof Node)) {
        return
      }

      if (cardContextMenuRef.current?.contains(target)) {
        return
      }

      setCardContextMenu(null)
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setCardContextMenu(null)
      }
    }

    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [cardContextMenu])

  useEffect(() => {
    if (!renameTargetId) {
      return
    }

    const focusTimer = window.setTimeout(() => {
      renameInputRef.current?.focus()
      renameInputRef.current?.select()
    }, 10)

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        closeRenameDialog()
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [renameTargetId])

  useEffect(() => {
    const mediaDevices = getMediaDevices()

    if (!mediaDevices?.enumerateDevices || !mediaDevices?.getUserMedia) {
      setAccessState('unsupported')
      return
    }

    function handleDeviceChange() {
      void refreshInputDevices()
    }

    mediaDevices.addEventListener?.('devicechange', handleDeviceChange)

    return () => {
      mediaDevices.removeEventListener?.('devicechange', handleDeviceChange)
    }
  }, [])

  useEffect(() => {
    if (!isVisible || !isEnabled || accessState === 'unsupported') {
      return
    }

    void refreshInputDevices()
  }, [accessState, isEnabled, isVisible])

  useEffect(() => {
    if (!isVisible || !isEnabled || accessState !== 'idle') {
      return
    }

    void handleRequestAccess()
  }, [accessState, isEnabled, isVisible])

  useEffect(() => {
    if (!isEnabled || accessState !== 'granted') {
      return
    }

    void Promise.all(channels.map((channel) => ensureChannelRuntime(channel)))

    const activeRuntimeIds = new Set(channels.map((channel) => channel.deviceId))
    Object.entries(runtimesRef.current).forEach(([deviceId, runtime]) => {
      if (activeRuntimeIds.has(deviceId)) {
        return
      }

      detachRuntime(runtime)
      delete runtimesRef.current[deviceId]
    })
  }, [accessState, channels, isEnabled])

  useEffect(() => {
    if (!isEnabled || accessState !== 'granted') {
      return
    }

    const intervalId = window.setInterval(() => {
      setChannels((current) =>
        current.map((channel) => {
          const runtime = runtimesRef.current[channel.deviceId]
          if (!runtime) {
            return channel.level === 0 ? channel : { ...channel, level: 0 }
          }

          const nextLevel = computeLevelFromAnalyser(runtime.analyser, runtime.analyserData)
          return Math.abs(nextLevel - channel.level) > 0.015 ? { ...channel, level: nextLevel } : channel
        }),
      )
    }, 90)

    return () => {
      window.clearInterval(intervalId)
    }
  }, [accessState, isEnabled])

  useEffect(() => {
    return () => {
      Object.values(runtimesRef.current).forEach(detachRuntime)
      runtimesRef.current = {}
      void audioContextRef.current?.close()
      audioContextRef.current = null
    }
  }, [])

  function detachRuntime(runtime: MicrophoneRuntime) {
    try {
      runtime.source.disconnect()
    } catch {
      // Ignore disconnect races during cleanup.
    }

    try {
      runtime.gain.disconnect()
    } catch {
      // Ignore disconnect races during cleanup.
    }

    try {
      runtime.analyser.disconnect()
    } catch {
      // Ignore disconnect races during cleanup.
    }

    runtime.stream.getTracks().forEach((track) => track.stop())
  }

  function getAudioContext() {
    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContext()
    }

    return audioContextRef.current
  }

  async function disablePanel() {
    Object.values(runtimesRef.current).forEach(detachRuntime)
    runtimesRef.current = {}

    setChannels((current) =>
      current.map((channel) => ({
        ...channel,
        isMuted: false,
        isMonitoring: false,
        level: 0,
        error: null,
      })),
    )

    if (audioContextRef.current) {
      await audioContextRef.current.close()
      audioContextRef.current = null
    }

    setAccessState('idle')
    setIsEnabled(false)
  }

  async function refreshInputDevices() {
    const mediaDevices = getMediaDevices()

    if (!mediaDevices?.enumerateDevices) {
      setAccessState('unsupported')
      return
    }

    try {
      const [enumeratedDevices, nativeEndpoints] = await Promise.all([
        mediaDevices.enumerateDevices().catch(() => []),
        window.playerDesktop.listCaptureEndpoints().catch(() => []),
      ])
      const inputDevices = enumeratedDevices.filter(
        (device) => device.kind === 'audioinput' && device.deviceId !== 'default' && device.deviceId !== 'communications',
      )
      const inputDevicesByLabel = new Map(inputDevices.map((device) => [normalizeDeviceLabel(createDeviceLabel(device, 0)), device]))
      const endpoints = nativeEndpoints.length > 0
        ? nativeEndpoints.filter(
            (endpoint) =>
              endpoint.state !== 'notPresent' &&
              endpoint.label.trim().length > 0 &&
              !(!isEndpointAvailable(endpoint) && isBluetoothCaptureEndpoint(endpoint)),
          )
        : inputDevices.map((device, index) => ({
            id: device.deviceId,
            label: createDeviceLabel(device, index),
            state: 'active' as const,
          }))

      setChannels((current) =>
        endpoints.map((endpoint, index) => {
          const activeDevice = inputDevicesByLabel.get(normalizeDeviceLabel(endpoint.label))
          const deviceId = activeDevice?.deviceId ?? `native:${endpoint.id}`
          const previousChannel = current.find(
            (channel) => channel.deviceId === deviceId || (channel.label === endpoint.label && !channel.isAvailable),
          )

          return {
            deviceId,
            label: endpoint.label.trim() || `Microfone ${index + 1}`,
            isAvailable: Boolean(activeDevice) && isEndpointAvailable(endpoint),
            customName: previousChannel?.customName ?? null,
            volume: previousChannel?.volume ?? 0.75,
            isMuted: previousChannel?.isMuted ?? false,
            isMonitoring: previousChannel?.isMonitoring ?? false,
            level: previousChannel?.level ?? 0,
            error: previousChannel?.error ?? null,
          }
        }),
      )

      if (endpoints.length === 0) {
        return
      }
    } catch {
      setAccessState('error')
    }
  }

  async function handleRequestAccess() {
    const mediaDevices = getMediaDevices()

    if (!mediaDevices?.getUserMedia) {
      setAccessState('unsupported')
      return
    }

    setAccessState('requesting')

    try {
      const stream = await mediaDevices.getUserMedia({ audio: true })
      stream.getTracks().forEach((track) => track.stop())
      setAccessState('granted')
      setIsEnabled(true)
      await refreshInputDevices()
    } catch {
      setIsEnabled(false)
      setAccessState('error')
    }
  }

  async function ensureChannelRuntime(channel: MicrophoneChannel) {
    if (runtimesRef.current[channel.deviceId]) {
      syncChannelRuntime(channel)
      return
    }

    if (!channel.isAvailable || !isEnabled || accessState !== 'granted') {
      return
    }

    try {
      const audioContext = getAudioContext()
      if (audioContext.state === 'suspended') {
        await audioContext.resume()
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: channel.deviceId ? { exact: channel.deviceId } : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      })

      const source = audioContext.createMediaStreamSource(stream)
      const gain = audioContext.createGain()
      const analyser = audioContext.createAnalyser()
      analyser.fftSize = 256
      source.connect(analyser)
      source.connect(gain)

      const runtime: MicrophoneRuntime = {
        stream,
        source,
        gain,
        analyser,
        analyserData: new Uint8Array(analyser.frequencyBinCount),
        isConnectedToDestination: false,
      }

      runtimesRef.current[channel.deviceId] = runtime
      syncChannelRuntime(channel)

      setChannels((current) =>
        current.map((candidate) =>
          candidate.deviceId === channel.deviceId
            ? {
                ...candidate,
                error: null,
              }
            : candidate,
        ),
      )
    } catch {
      setChannels((current) =>
        current.map((candidate) =>
          candidate.deviceId === channel.deviceId
            ? {
                ...candidate,
                error: 'Não foi possível abrir este microfone.',
              }
            : candidate,
        ),
      )
    }
  }

  function syncChannelRuntime(channel: MicrophoneChannel) {
    const runtime = runtimesRef.current[channel.deviceId]

    if (!runtime) {
      return
    }

    runtime.gain.gain.value = channel.isMuted ? 0 : getFaderGain(channel.volume * 100)

    if (channel.isMonitoring && !runtime.isConnectedToDestination) {
      runtime.gain.connect(getAudioContext().destination)
      runtime.isConnectedToDestination = true
      return
    }

    if (!channel.isMonitoring && runtime.isConnectedToDestination) {
      runtime.gain.disconnect()
      runtime.isConnectedToDestination = false
    }
  }

  function updateChannel(deviceId: string, updater: (channel: MicrophoneChannel) => MicrophoneChannel) {
    setChannels((current) =>
      current.map((channel) => {
        if (channel.deviceId !== deviceId) {
          return channel
        }

        const nextChannel = updater(channel)
        syncChannelRuntime(nextChannel)
        return nextChannel
      }),
    )
  }

  function handleVolumeChange(deviceId: string, event: ChangeEvent<HTMLInputElement>) {
    const nextVolume = Number(event.target.value) / 1000
    updateChannel(deviceId, (channel) => ({
      ...channel,
      volume: nextVolume,
      isMuted: nextVolume <= 0,
    }))
  }

  function handleToggleMute(deviceId: string) {
    updateChannel(deviceId, (channel) => ({
      ...channel,
      isMuted: !channel.isMuted,
    }))
  }

  async function handleToggleMonitoring(deviceId: string) {
    const targetChannel = channels.find((channel) => channel.deviceId === deviceId)

    if (!targetChannel) {
      return
    }

    if (!runtimesRef.current[deviceId]) {
      await ensureChannelRuntime(targetChannel)
    }

    updateChannel(deviceId, (channel) => ({
      ...channel,
      isMonitoring: !channel.isMonitoring,
    }))
  }

  function handleAccessButtonContextMenu(event: ReactMouseEvent<HTMLButtonElement>) {
    event.preventDefault()
    setIsActionMenuOpen(true)
  }

  async function handleTogglePanel() {
    setIsActionMenuOpen(false)

    if (isEnabled) {
      await disablePanel()
      return
    }

    await handleRequestAccess()
  }

  async function handleRefreshDevicesFromMenu() {
    setIsActionMenuOpen(false)

    if (!isEnabled) {
      return
    }

    await refreshInputDevices()
  }

  function handleCardContextMenu(event: ReactMouseEvent<HTMLElement>, deviceId: string) {
    event.preventDefault()
    setIsActionMenuOpen(false)
    setCardContextMenu({
      deviceId,
      x: event.clientX,
      y: event.clientY,
    })
  }

  function openRenameDialog(deviceId: string) {
    const channel = channels.find((candidate) => candidate.deviceId === deviceId)
    setCardContextMenu(null)
    setRenameTargetId(deviceId)
    setDraftCustomName(channel?.customName ?? '')
    setRenameValidationMessage('')
  }

  function closeRenameDialog() {
    setRenameTargetId(null)
    setDraftCustomName('')
    setRenameValidationMessage('')
  }

  function submitRename() {
    if (!renameTargetId) {
      return
    }

    const trimmedName = draftCustomName.trim()

    if (trimmedName.length > 42) {
      setRenameValidationMessage('Use no máximo 42 caracteres.')
      return
    }

    updateChannel(renameTargetId, (channel) => ({
      ...channel,
      customName: trimmedName || null,
    }))

    closeRenameDialog()
  }

  function handleRenameInputKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      submitRename()
    }
  }

  function handleTabDragStart(event: DragEvent<HTMLButtonElement>, tabIndex: number) {
    setDragSourceTabIndex(tabIndex)
    setDragSourceCardId(null)
    setDragSourceCardTabIndex(null)
    setDragTargetCardId(null)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(MICROPHONE_TAB_MIME, String(tabIndex))
  }

  function handleTabDragEnter(event: DragEvent<HTMLButtonElement>, tabIndex: number) {
    event.preventDefault()

    if (dragSourceCardId) {
      if (dragSourceCardTabIndex !== tabIndex) {
        setDragTargetTabIndex(tabIndex)
      }
      return
    }

    if (dragSourceTabIndex === null || dragSourceTabIndex === tabIndex) {
      return
    }

    setDragTargetTabIndex(tabIndex)
  }

  function handleTabDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }

  function handleTabDragEnd() {
    setDragSourceTabIndex(null)
    setDragTargetTabIndex(null)
  }

  function handleTabDrop(event: DragEvent<HTMLButtonElement>, tabIndex: number) {
    event.preventDefault()

    if (dragSourceCardId) {
      moveCardToTab(dragSourceCardId, dragSourceCardTabIndex, tabIndex)
      handleCardDragEnd()
      return
    }

    if (dragSourceTabIndex === null || dragSourceTabIndex === tabIndex) {
      handleTabDragEnd()
      return
    }

    setTabOrder((current) => {
      const next = [...current]
      const [movedTab] = next.splice(dragSourceTabIndex, 1)
      next.splice(tabIndex, 0, movedTab)
      return next
    })

    if (activeTab === dragSourceTabIndex) {
      setActiveTab(tabIndex)
    } else if (dragSourceTabIndex < tabIndex && activeTab > dragSourceTabIndex && activeTab <= tabIndex) {
      setActiveTab((current) => current - 1)
    } else if (dragSourceTabIndex > tabIndex && activeTab >= tabIndex && activeTab < dragSourceTabIndex) {
      setActiveTab((current) => current + 1)
    }

    handleTabDragEnd()
  }

  function moveCardToTab(deviceId: string, sourceTabIndex: number | null, targetVisualTabIndex: number) {
    if (sourceTabIndex === null) {
      return
    }

    const targetTabIndex = tabOrder[targetVisualTabIndex] ?? targetVisualTabIndex

    setChannelTabIds((current) => {
      const next: [string[], string[]] = [current[0].filter((id) => id !== deviceId), current[1].filter((id) => id !== deviceId)]
      const targetTab = [...next[targetTabIndex]]
      if (!targetTab.includes(deviceId)) {
        targetTab.push(deviceId)
      }
      next[targetTabIndex] = targetTab
      return next
    })

    setActiveTab(targetVisualTabIndex)
  }

  function handleCardDragStart(event: DragEvent<HTMLElement>, deviceId: string, visualTabIndex: number) {
    if (isStereoMixChannel(channelsById.get(deviceId) ?? { label: '' })) {
      event.preventDefault()
      return
    }

    setDragSourceCardId(deviceId)
    setDragSourceCardTabIndex(tabOrder[visualTabIndex] ?? visualTabIndex)
    setDragTargetCardId(null)
    setDragSourceTabIndex(null)
    setDragTargetTabIndex(null)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(MICROPHONE_CARD_MIME, deviceId)
  }

  function handleCardDragEnter(event: DragEvent<HTMLElement>, deviceId: string) {
    if (isStereoMixChannel(channelsById.get(deviceId) ?? { label: '' })) {
      return
    }

    event.preventDefault()

    if (!dragSourceCardId || dragSourceCardId === deviceId) {
      return
    }

    setDragTargetCardId(deviceId)
  }

  function handleCardDragOver(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }

  function handleCardDragEnd() {
    setDragSourceCardId(null)
    setDragSourceCardTabIndex(null)
    setDragTargetCardId(null)
    setDragTargetTabIndex(null)
  }

  function handleCardDrop(event: DragEvent<HTMLElement>, targetDeviceId: string, visualTabIndex: number) {
    if (isStereoMixChannel(channelsById.get(targetDeviceId) ?? { label: '' })) {
      return
    }

    event.preventDefault()

    if (!dragSourceCardId || dragSourceCardId === targetDeviceId) {
      handleCardDragEnd()
      return
    }

    const targetTabIndex = tabOrder[visualTabIndex] ?? visualTabIndex

    setChannelTabIds((current) => {
      const next: [string[], string[]] = [current[0].filter((id) => id !== dragSourceCardId), current[1].filter((id) => id !== dragSourceCardId)]
      const targetTab = [...next[targetTabIndex]]
      const targetIndex = targetTab.indexOf(targetDeviceId)

      if (targetIndex === -1) {
        targetTab.push(dragSourceCardId)
      } else {
        targetTab.splice(targetIndex, 0, dragSourceCardId)
      }

      next[targetTabIndex] = targetTab
      return next
    })

    handleCardDragEnd()
  }

  return (
    <article className={`track-panel microphone-panel accent-sun${isActionMenuOpen ? ' is-context-menu-open' : ''}`}>
      <div className="microphone-panel-header">
        {shouldShowTabs ? (
          <div className="microphone-panel-tabs" role="tablist" aria-label="Páginas de microfones">
            {orderedChannelPages.map((page, index) => {
              const isStereoMixTab = index === orderedChannelPages.length - 1 && stereoMixChannels.length > 0

              return (
              <button
                key={isStereoMixTab ? 'microphone-stereo-mix-tab' : `microphone-tab-${tabOrder[index]}`}
                className={`microphone-panel-tab ${index === activeTab ? 'is-active' : ''} ${
                  dragTargetTabIndex === index ? 'is-drop-target' : ''
                } ${dragSourceTabIndex === index ? 'is-drag-source' : ''}`}
                type="button"
                role="tab"
                aria-selected={index === activeTab}
                aria-controls={`microphone-panel-page-${index}`}
                id={`microphone-panel-tab-${index}`}
                onClick={() => setActiveTab(index)}
                draggable={!isStereoMixTab}
                onDragStart={isStereoMixTab ? undefined : (event) => handleTabDragStart(event, index)}
                onDragEnter={isStereoMixTab ? undefined : (event) => handleTabDragEnter(event, index)}
                onDragOver={isStereoMixTab ? undefined : handleTabDragOver}
                onDragEnd={isStereoMixTab ? undefined : handleTabDragEnd}
                onDrop={isStereoMixTab ? undefined : (event) => handleTabDrop(event, index)}
              >
                {isStereoMixTab ? 'Mixagem estéreo' : `Aba ${index + 1}`}
                <span className="microphone-panel-tab-count">{page.length}</span>
              </button>
              )
            })}
          </div>
        ) : null}
        <div className="track-header-actions microphone-panel-heading-group">
          <div className="microphone-panel-action-anchor" ref={actionMenuAnchorRef}>
            <button
              className={`microphone-panel-toggle ${isEnabled ? 'is-on' : 'is-off'}${accessState === 'requesting' ? ' is-busy' : ''}`}
              type="button"
              onClick={() => void handleTogglePanel()}
              onContextMenu={handleAccessButtonContextMenu}
              disabled={accessState === 'requesting' || accessState === 'unsupported'}
              aria-label={accessState === 'requesting' ? 'Ativando pista de gravação e monitoramento' : isEnabled ? 'Desativar pista de gravação e monitoramento' : 'Ativar pista de gravação e monitoramento'}
              aria-pressed={isEnabled}
              aria-haspopup="menu"
              aria-expanded={isActionMenuOpen}
              title={accessState === 'requesting' ? 'Ativando...' : isEnabled ? 'Desativar' : 'Ativar'}
            >
              <span className="microphone-panel-toggle-track" aria-hidden="true">
                <span className="microphone-panel-toggle-thumb" />
              </span>
            </button>
            {isActionMenuOpen ? (
              <div className="microphone-panel-context-menu" ref={actionMenuRef} role="menu" aria-label="Ações do microfone">
                <button className="microphone-panel-context-action" type="button" role="menuitem" onClick={() => void handleRefreshDevicesFromMenu()}>
                  Atualizar Lista
                </button>
              </div>
            ) : null}
          </div>
          <p className="track-kicker microphone-panel-heading">Microfones</p>
        </div>
      </div>
      <div
        className="microphone-channel-grid"
        role="list"
        aria-label="Canais de microfone"
        id={`microphone-panel-page-${activeTab}`}
        aria-labelledby={shouldShowTabs ? `microphone-panel-tab-${activeTab}` : undefined}
      >
        {channels.length === 0 ? (
          <div className="microphone-empty-state">
            {accessState === 'unsupported'
              ? 'Microfones não suportados neste ambiente.'
              : !isEnabled
                ? 'Ative a pista para liberar e listar os microfones.'
                : 'Nenhum microfone disponível no momento.'}
          </div>
        ) : (
          visibleChannels.map((channel) => (
            <section
              key={channel.deviceId}
              className={`microphone-channel-card ${!channel.isAvailable ? 'is-unavailable' : ''} ${dragSourceCardId === channel.deviceId ? 'is-drag-source' : ''} ${
                dragTargetCardId === channel.deviceId ? 'is-drop-target' : ''
              }`}
              role="listitem"
              aria-label={`${channel.customName ? `${channel.customName} (${channel.label})` : channel.label}${channel.isAvailable ? '' : ', indisponível'}`}
              onDragEnter={(event) => handleCardDragEnter(event, channel.deviceId)}
              onDragOver={handleCardDragOver}
              onDragEnd={handleCardDragEnd}
              onDrop={(event) => handleCardDrop(event, channel.deviceId, activeTab)}
              onContextMenu={(event) => handleCardContextMenu(event, channel.deviceId)}
            >
              {(() => {
                const levelPercentage = Math.round(channel.level * 100)
                const levelTone = getLevelTone(channel.level)

                return (
                  <>
                    <div className="microphone-channel-main">
                      <div
                        className="microphone-channel-top microphone-channel-drag-handle"
                        draggable
                        onDragStart={(event) => handleCardDragStart(event, channel.deviceId, activeTab)}
                      >
                        <div className={`microphone-channel-copy ${channel.customName ? 'has-custom-name' : ''}`}>
                          <p className="microphone-channel-device-name">{channel.label}</p>
                          {!channel.isAvailable ? <span className="microphone-channel-status">Não conectado</span> : null}
                          {channel.customName ? <h3 className="microphone-channel-name">{channel.customName}</h3> : null}
                        </div>
                      </div>

                      <div className="microphone-channel-controls">
                        {(() => {
                          const isMuteActive = channel.isMuted || channel.volume <= 0.0001

                          return (
                            <>
                        <button
                          className={`microphone-panel-button microphone-channel-icon-button ${channel.isMonitoring ? 'is-primary' : 'is-secondary'}`}
                          type="button"
                          onClick={() => void handleToggleMonitoring(channel.deviceId)}
                          disabled={!channel.isAvailable || !isEnabled || accessState !== 'granted'}
                          aria-label={channel.isMonitoring ? `Parar audição do canal ${channel.label}` : `Ouvir canal ${channel.label}`}
                          title={channel.isMonitoring ? 'Parar Audição' : 'Ouvir'}
                        >
                          <img
                            src={orelhaIcon}
                            alt=""
                            aria-hidden="true"
                            className={`microphone-channel-monitor-icon ${channel.isMonitoring ? 'is-active' : ''}`}
                          />
                        </button>
                        <button
                          className={`microphone-panel-button microphone-channel-icon-button ${isMuteActive ? 'is-danger' : 'is-secondary'}`}
                          type="button"
                          disabled
                          aria-label={`Gravar canal ${channel.label} (sem atribuição)`}
                          title="Gravar (sem atribuição)"
                        >
                          <img src={recIcon} alt="" aria-hidden="true" className="microphone-channel-rec-icon" />
                        </button>
                            </>
                          )
                        })()}
                      </div>

                    <div
                      className="microphone-channel-bottom-row"
                      draggable={false}
                      onPointerDown={(event) => event.stopPropagation()}
                      onMouseDown={(event) => event.stopPropagation()}
                      onDragStart={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                      }}
                    >
                      <div className="microphone-level-track" aria-hidden="true">
                        <div className={`microphone-level-fill is-${levelTone}`} style={{ width: `${levelPercentage}%` }} />
                      </div>
                    </div>
                    </div>

                    <div
                      className="microphone-channel-side"
                      draggable={false}
                      onPointerDown={(event) => event.stopPropagation()}
                      onMouseDown={(event) => event.stopPropagation()}
                      onDragStart={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                      }}
                    >
                      <label
                        className="microphone-volume-row"
                        aria-label={`Volume do canal ${channel.label}`}
                        draggable={false}
                        onDragStart={(event) => {
                          event.preventDefault()
                          event.stopPropagation()
                        }}
                      >
                        <input
                          type="range"
                          min="0"
                          max="1000"
                          step="1"
                          value={Math.round(channel.volume * 1000)}
                          onChange={(event) => handleVolumeChange(channel.deviceId, event)}
                          disabled={!channel.isAvailable || !isEnabled || accessState !== 'granted'}
                          draggable={false}
                          onDragStart={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                          }}
                        />
                        <strong
                          draggable={false}
                          onDragStart={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                          }}
                        >
                          {Math.round(channel.volume * 100)}%
                        </strong>
                        <button
                          className={`microphone-panel-button microphone-channel-icon-button microphone-channel-mute-button ${
                            channel.isMuted || channel.volume <= 0.0001 ? 'is-danger' : 'is-secondary'
                          }`}
                          type="button"
                          onClick={() => handleToggleMute(channel.deviceId)}
                          disabled={!channel.isAvailable || !isEnabled || accessState !== 'granted'}
                          aria-label={channel.isMuted || channel.volume <= 0.0001 ? `Desmutar canal ${channel.label}` : `Mutar canal ${channel.label}`}
                          title={channel.isMuted || channel.volume <= 0.0001 ? 'Desmutar' : 'Mutar'}
                        >
                          <img
                            src={channel.isMuted || channel.volume <= 0.0001 ? semSomIcon : comSomIcon}
                            alt=""
                            aria-hidden="true"
                            className="microphone-channel-mute-icon"
                          />
                        </button>
                      </label>
                    </div>

                    {channel.error ? <div className="microphone-channel-error">{channel.error}</div> : null}
                  </>
                )
              })()}
            </section>
          ))
        )}
      </div>
      {typeof document !== 'undefined' && cardContextMenu
        ? createPortal(
            <div
              className="microphone-panel-context-menu microphone-panel-context-menu--floating"
              ref={cardContextMenuRef}
              role="menu"
              aria-label="Ações do card de microfone"
              style={{ left: cardContextMenu.x, top: cardContextMenu.y }}
            >
              <button className="microphone-panel-context-action" type="button" role="menuitem" onClick={() => openRenameDialog(cardContextMenu.deviceId)}>
                Nomear Card
              </button>
            </div>,
            document.body,
          )
        : null}
      {typeof document !== 'undefined' && renameTargetId
        ? createPortal(
            <div className="track-dialog-backdrop" role="presentation" onClick={closeRenameDialog}>
              <div
                className="track-dialog microphone-rename-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="microphone-rename-dialog-title"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="track-dialog-header">
                  <span className="track-dialog-eyebrow">Gravação / Monitoramento</span>
                  <h2 id="microphone-rename-dialog-title" className="track-dialog-title">
                    Nome do Card
                  </h2>
                </div>

                <div className="track-dialog-actions microphone-rename-dialog-actions microphone-rename-dialog-actions--top">
                  <button className="track-dialog-button is-secondary" type="button" onClick={closeRenameDialog}>
                    Cancelar
                  </button>
                  <button className="track-dialog-button is-primary" type="button" onClick={submitRename}>
                    Salvar
                  </button>
                </div>

                <label className="track-dialog-field microphone-rename-dialog-field">
                  <input
                    ref={renameInputRef}
                    className="track-dialog-input microphone-rename-dialog-input"
                    type="text"
                    value={draftCustomName}
                    onChange={(event) => {
                      setDraftCustomName(event.target.value)
                      if (renameValidationMessage) {
                        setRenameValidationMessage('')
                      }
                    }}
                    onKeyDown={handleRenameInputKeyDown}
                    placeholder="Ex.: Voz principal"
                    spellCheck={false}
                  />
                </label>

                <div className="track-dialog-feedback microphone-rename-dialog-feedback" aria-live="polite">
                  {renameValidationMessage}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </article>
  )
}
