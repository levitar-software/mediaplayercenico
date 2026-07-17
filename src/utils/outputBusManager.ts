export const DEFAULT_AUDIO_OUTPUT_DEVICE_ID = 'default'

export class OutputBusUnavailableError extends Error {
  readonly deviceId: string
  readonly deviceLabel: string

  constructor(message: string, deviceId: string, deviceLabel: string) {
    super(message)
    this.name = 'OutputBusUnavailableError'
    this.deviceId = deviceId
    this.deviceLabel = deviceLabel
  }
}

type AudioContextWithSinkId = AudioContext & {
  setSinkId?: (sinkId: string) => Promise<void>
}

type UnavailableOutputBehavior = 'fallbackToDefault' | 'blockAndWarn'

interface OutputBusRequestOptions {
  availableDeviceIds?: Iterable<string>
  unavailableBehavior?: UnavailableOutputBehavior
  deviceLabel?: string
  fallbackDeviceId?: string
  fallbackDeviceLabel?: string
}

export interface OutputBus {
  deviceId: string
  audioContext: AudioContext
}

export class OutputBusManager {
  private buses = new Map<string, OutputBus>()
  private readonly onFallback?: (message: string) => void

  constructor(onFallback?: (message: string) => void) {
    this.onFallback = onFallback
  }

  async getOutputBus(deviceId = DEFAULT_AUDIO_OUTPUT_DEVICE_ID, options: OutputBusRequestOptions = {}): Promise<OutputBus> {
    const normalizedDeviceId = deviceId || DEFAULT_AUDIO_OUTPUT_DEVICE_ID
    const requestedDeviceId = normalizedDeviceId
    const unavailableBehavior = options.unavailableBehavior ?? 'fallbackToDefault'
    const normalizedFallbackDeviceId = options.fallbackDeviceId || DEFAULT_AUDIO_OUTPUT_DEVICE_ID
    const availableDeviceIds = options.availableDeviceIds ? new Set(options.availableDeviceIds) : null

    const getFallbackBus = (message: string) => {
      const shouldUseAlternativeFallback =
        normalizedFallbackDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID &&
        normalizedFallbackDeviceId !== normalizedDeviceId &&
        (!availableDeviceIds || availableDeviceIds.has(normalizedFallbackDeviceId))

      if (shouldUseAlternativeFallback) {
        this.onFallback?.(`${message} Usando a saída padrão alternativa "${options.fallbackDeviceLabel ?? 'Saída alternativa'}".`)
        return this.getOutputBus(normalizedFallbackDeviceId, {
          ...options,
          fallbackDeviceId: DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
        })
      }

      this.onFallback?.(`${message} Usando a saída padrão do sistema.`)
      return this.getOutputBus(DEFAULT_AUDIO_OUTPUT_DEVICE_ID, {
        ...options,
        fallbackDeviceId: DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
      })
    }

    if (
      normalizedDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID &&
      availableDeviceIds &&
      !availableDeviceIds.has(normalizedDeviceId)
    ) {
      if (unavailableBehavior === 'blockAndWarn') {
        throw new OutputBusUnavailableError(
          'A saída de áudio configurada está indisponível.',
          requestedDeviceId,
          options.deviceLabel ?? 'Saída de áudio indisponível',
        )
      }

      return getFallbackBus('A saída de áudio configurada está indisponível.')
    }

    const existingBus = this.buses.get(normalizedDeviceId)

    if (existingBus) {
      if (existingBus.audioContext.state === 'suspended') {
        await existingBus.audioContext.resume()
      }

      return existingBus
    }

    const audioContext = new AudioContext() as AudioContextWithSinkId

    if (normalizedDeviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID) {
      if (typeof audioContext.setSinkId !== 'function') {
        await audioContext.close()
        if (unavailableBehavior === 'blockAndWarn') {
          throw new OutputBusUnavailableError(
            'Este navegador não permite escolher a saída de áudio.',
            requestedDeviceId,
            options.deviceLabel ?? 'Saída de áudio selecionada',
          )
        }

        return getFallbackBus('Este navegador não permite escolher a saída de áudio.')
      }

      try {
        await audioContext.setSinkId(normalizedDeviceId)
      } catch {
        await audioContext.close()
        this.buses.delete(normalizedDeviceId)

        if (unavailableBehavior === 'blockAndWarn') {
          throw new OutputBusUnavailableError(
            'Não foi possível usar a saída de áudio escolhida.',
            requestedDeviceId,
            options.deviceLabel ?? 'Saída de áudio selecionada',
          )
        }

        return getFallbackBus('Não foi possível usar a saída de áudio escolhida.')
      }
    }

    if (audioContext.state === 'suspended') {
      await audioContext.resume()
    }

    const bus = {
      deviceId: normalizedDeviceId,
      audioContext,
    }

    this.buses.set(normalizedDeviceId, bus)
    return bus
  }

  async invalidateDevice(deviceId: string) {
    const normalizedDeviceId = deviceId || DEFAULT_AUDIO_OUTPUT_DEVICE_ID
    const bus = this.buses.get(normalizedDeviceId)

    if (!bus) {
      return
    }

    this.buses.delete(normalizedDeviceId)
    await bus.audioContext.close().catch(() => undefined)
  }

  async invalidateUnavailableDevices(availableDeviceIds: Iterable<string>) {
    const available = new Set(availableDeviceIds)
    const unavailableBusIds = [...this.buses.keys()].filter(
      (deviceId) => deviceId !== DEFAULT_AUDIO_OUTPUT_DEVICE_ID && !available.has(deviceId),
    )

    await Promise.allSettled(unavailableBusIds.map((deviceId) => this.invalidateDevice(deviceId)))
  }

  async closeAll() {
    const buses = [...this.buses.values()]
    this.buses.clear()

    await Promise.allSettled(buses.map((bus) => bus.audioContext.close()))
  }
}
