import { DEFAULT_AUDIO_OUTPUT_DEVICE_ID, OutputBusUnavailableError, type OutputBusManager } from './outputBusManager'

export interface AudioOutputDevice {
  deviceId: string
  label: string
  isDefault: boolean
}

type MediaDevicesWithOutputSelection = MediaDevices & {
  selectAudioOutput?: () => Promise<MediaDeviceInfo>
}

const DEFAULT_OUTPUT_DEVICE: AudioOutputDevice = {
  deviceId: DEFAULT_AUDIO_OUTPUT_DEVICE_ID,
  label: 'Saída padrão do sistema',
  isDefault: true,
}

function getMediaDevices() {
  return typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined
}

export class AudioDeviceManager {
  private devices: AudioOutputDevice[] = [DEFAULT_OUTPUT_DEVICE]
  private listeners = new Set<(devices: AudioOutputDevice[]) => void>()
  private readonly handleDeviceChange = () => {
    void this.refreshDevices()
  }

  constructor() {
    const mediaDevices = getMediaDevices()

    if (mediaDevices?.addEventListener) {
      mediaDevices.addEventListener('devicechange', this.handleDeviceChange)
    } else if (mediaDevices) {
      mediaDevices.ondevicechange = this.handleDeviceChange
    }
  }

  get canSelectAudioOutput() {
    const mediaDevices = getMediaDevices() as MediaDevicesWithOutputSelection | undefined
    return typeof mediaDevices?.selectAudioOutput === 'function'
  }

  getDevices() {
    return this.devices
  }

  getAvailableDeviceIds() {
    return this.devices.map((device) => device.deviceId)
  }

  getDeviceLabel(deviceId: string | null | undefined) {
    if (!deviceId || deviceId === DEFAULT_AUDIO_OUTPUT_DEVICE_ID) {
      return DEFAULT_OUTPUT_DEVICE.label
    }

    return this.devices.find((device) => device.deviceId === deviceId)?.label ?? 'Saída de áudio indisponível'
  }

  subscribe(listener: (devices: AudioOutputDevice[]) => void) {
    this.listeners.add(listener)
    listener(this.devices)

    return () => {
      this.listeners.delete(listener)
    }
  }

  async refreshDevices() {
    const mediaDevices = getMediaDevices()

    if (!mediaDevices?.enumerateDevices) {
      this.setDevices([DEFAULT_OUTPUT_DEVICE])
      return this.devices
    }

    try {
      const enumeratedDevices = await mediaDevices.enumerateDevices()
      const audioOutputs = enumeratedDevices.filter((device) => device.kind === 'audiooutput')
      const seenDeviceIds = new Set([DEFAULT_AUDIO_OUTPUT_DEVICE_ID])
      const outputDevices = audioOutputs.flatMap<AudioOutputDevice>((device, index) => {
        const deviceId = device.deviceId || DEFAULT_AUDIO_OUTPUT_DEVICE_ID

        if (seenDeviceIds.has(deviceId)) {
          return []
        }

        seenDeviceIds.add(deviceId)

        return [
          {
            deviceId,
            label: device.label || `Saída de áudio ${index + 1}`,
            isDefault: false,
          },
        ]
      })

      this.setDevices([DEFAULT_OUTPUT_DEVICE, ...outputDevices])
    } catch {
      this.setDevices([DEFAULT_OUTPUT_DEVICE])
    }

    return this.devices
  }

  isDeviceConnected(deviceId: string | null | undefined) {
    if (!deviceId || deviceId === DEFAULT_AUDIO_OUTPUT_DEVICE_ID) {
      return true
    }

    return this.devices.some((device) => device.deviceId === deviceId)
  }

  async selectAudioOutput() {
    const mediaDevices = getMediaDevices() as MediaDevicesWithOutputSelection | undefined

    if (typeof mediaDevices?.selectAudioOutput !== 'function') {
      return null
    }

    const selectedDevice = await mediaDevices.selectAudioOutput()
    await this.refreshDevices()

    if (!selectedDevice.deviceId) {
      return DEFAULT_OUTPUT_DEVICE
    }

    return (
      this.devices.find((device) => device.deviceId === selectedDevice.deviceId) ?? {
        deviceId: selectedDevice.deviceId,
        label: selectedDevice.label || 'Saída de áudio selecionada',
        isDefault: false,
      }
    )
  }

  async testOutput(deviceId: string, outputBusManager: OutputBusManager) {
    if (!this.isDeviceConnected(deviceId)) {
      throw new OutputBusUnavailableError(
        'Não foi possível testar esta saída porque o dispositivo está indisponível.',
        deviceId,
        this.getDeviceLabel(deviceId),
      )
    }

    const bus = await outputBusManager.getOutputBus(deviceId, {
      availableDeviceIds: this.getAvailableDeviceIds(),
      unavailableBehavior: 'blockAndWarn',
      deviceLabel: this.getDeviceLabel(deviceId),
    })
    const context = bus.audioContext
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const now = context.currentTime

    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(880, now)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(now)
    oscillator.stop(now + 0.2)
  }

  dispose() {
    const mediaDevices = getMediaDevices()

    if (mediaDevices?.removeEventListener) {
      mediaDevices.removeEventListener('devicechange', this.handleDeviceChange)
    } else if (mediaDevices?.ondevicechange === this.handleDeviceChange) {
      mediaDevices.ondevicechange = null
    }

    this.listeners.clear()
  }

  private setDevices(devices: AudioOutputDevice[]) {
    this.devices = devices
    this.listeners.forEach((listener) => listener(devices))
  }
}
