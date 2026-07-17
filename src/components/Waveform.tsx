import { useId } from 'react'
import './Waveform.css'

interface WaveformProps {
  peaks: number[]
  progress: number
  status: 'idle' | 'loading' | 'ready' | 'error'
  onSeek: (progress: number) => void
}

export function Waveform({ peaks, progress, status, onSeek }: WaveformProps) {
  const waveformId = useId().replace(/:/g, '')

  function seekFromPointer(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.type === 'pointermove' && (event.buttons & 1) !== 1) {
      return
    }

    const viewport = event.currentTarget.querySelector('.waveform-viewport')

    if (!(viewport instanceof HTMLElement)) {
      return
    }

    const rect = viewport.getBoundingClientRect()
    const nextProgress = (event.clientX - rect.left) / rect.width
    onSeek(Math.min(1, Math.max(0, nextProgress)))
  }

  function buildWavePath() {
    const center = 50
    const maxAmplitude = 43
    const topPoints = peaks.map((peak, index) => {
      const x = peaks.length > 1 ? (index / (peaks.length - 1)) * 100 : 0
      const y = center - peak * maxAmplitude
      return `${x.toFixed(3)},${y.toFixed(3)}`
    })
    const bottomPoints = peaks
      .map((peak, index) => {
        const x = peaks.length > 1 ? (index / (peaks.length - 1)) * 100 : 0
        const y = center + peak * maxAmplitude
        return `${x.toFixed(3)},${y.toFixed(3)}`
      })
      .reverse()

    return `M ${topPoints.join(' L ')} L ${bottomPoints.join(' L ')} Z`
  }

  if (status === 'loading') {
    return <div className="waveform-shell waveform-state">Gerando visualização da onda...</div>
  }

  if (status === 'error') {
    return <div className="waveform-shell waveform-state">Não foi possível renderizar a onda deste arquivo.</div>
  }

  if (peaks.length === 0) {
    return <div className="waveform-shell waveform-state">Carregue um áudio para visualizar a onda sonora.</div>
  }

  return (
    <button
      className="waveform-shell waveform-button"
      type="button"
      onPointerDown={seekFromPointer}
      onPointerMove={seekFromPointer}
      aria-label="Selecionar posição da música no gráfico da onda"
    >
      <span className="waveform-viewport">
        <svg className="waveform-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={`${waveformId}-played`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#ffe168" />
              <stop offset="100%" stopColor="#ff784d" />
            </linearGradient>
            <clipPath id={`${waveformId}-clip`}>
              <rect x="0" y="0" width={Math.max(0, Math.min(100, progress * 100))} height="100" />
            </clipPath>
          </defs>
          <line className="waveform-centerline" x1="0" x2="100" y1="50" y2="50" />
          <path className="waveform-shape waveform-shape-base" d={buildWavePath()} />
          <path
            className="waveform-shape waveform-shape-played"
            d={buildWavePath()}
            fill={`url(#${waveformId}-played)`}
            clipPath={`url(#${waveformId}-clip)`}
          />
        </svg>
        <span className="waveform-playhead" style={{ left: `${progress * 100}%` }} />
      </span>
    </button>
  )
}
