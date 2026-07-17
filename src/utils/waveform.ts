const SAMPLE_POINTS = 640
const ABSOLUTE_SILENCE_FLOOR = 0.0008
const RELATIVE_SILENCE_RATIO = 0.006

function getAudioChannels(audioBuffer: AudioBuffer) {
  return Array.from({ length: audioBuffer.numberOfChannels }, (_, index) => audioBuffer.getChannelData(index))
}

function percentile(values: number[], ratio: number) {
  if (values.length === 0) {
    return 1
  }

  const sorted = [...values].sort((left, right) => left - right)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * ratio)))
  return sorted[index] || 1
}

function buildEnergyEnvelope(audioBuffer: AudioBuffer) {
  const channels = getAudioChannels(audioBuffer)
  const length = audioBuffer.length
  const envelope: Array<{ rms: number; energy: number }> = []

  for (let pointIndex = 0; pointIndex < SAMPLE_POINTS; pointIndex += 1) {
    const start = Math.floor((pointIndex / SAMPLE_POINTS) * length)
    const end = Math.floor(((pointIndex + 1) / SAMPLE_POINTS) * length)
    let peak = 0
    let sumSquares = 0
    let count = 0

    for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
      for (const channel of channels) {
        const value = channel[sampleIndex] ?? 0
        const amplitude = Math.abs(value)

        if (amplitude > peak) {
          peak = amplitude
        }

        sumSquares += value * value
        count += 1
      }
    }

    const rms = count > 0 ? Math.sqrt(sumSquares / count) : 0

    envelope.push({
      rms,
      energy: rms * 0.92 + peak * 0.08,
    })
  }

  return envelope
}

async function decodeWaveformPeaks(arrayBuffer: ArrayBuffer) {
  const context = new AudioContext()

  try {
    const audioBuffer = await context.decodeAudioData(arrayBuffer)
    const envelope = buildEnergyEnvelope(audioBuffer)
    const maxRms = Math.max(...envelope.map((point) => point.rms), 0)
    const silenceThreshold = Math.max(ABSOLUTE_SILENCE_FLOOR, maxRms * RELATIVE_SILENCE_RATIO)
    const gated = envelope.map((point) => (point.rms <= silenceThreshold ? 0 : point.energy))
    const audibleValues = gated.filter((value) => value > 0)
    const reference = percentile(audibleValues, 0.98)

    return gated.map((value) => {
      if (value <= 0) {
        return 0
      }

      return Math.min(1, value / reference)
    })
  } finally {
    await context.close()
  }
}

export async function buildWaveformPeaks(file: File) {
  return decodeWaveformPeaks(await file.arrayBuffer())
}

export async function buildWaveformPeaksFromArrayBuffer(arrayBuffer: ArrayBuffer) {
  return decodeWaveformPeaks(arrayBuffer)
}

export async function buildWaveformPeaksFromUrl(url: string) {
  const response = await fetch(url)
  return decodeWaveformPeaks(await response.arrayBuffer())
}
