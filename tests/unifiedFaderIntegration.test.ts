import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const projectFile = (...segments: string[]) => path.join(process.cwd(), ...segments)

describe('unified fader integration', () => {
  it('applies the same gain conversion to each user-facing audio fader', async () => {
    const [appSource, trackSource, videoSource, microphoneSource] = await Promise.all([
      readFile(projectFile('src', 'App.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'TrackPlayer.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'VideoTrackPlayer.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'MicrophoneManagerPanel.tsx'), 'utf8'),
    ])

    expect(trackSource).toContain('getFaderOutputVolume(nextVolume, outputGain)')
    expect(videoSource).toContain('getFaderOutputVolume(nextVolume, outputGain)')
    expect(appSource).toContain('getFaderOutputVolume(clampedVolume, masterGainFactor)')
    expect(appSource).toContain('getCombinedOutputVolume(')
    expect(microphoneSource).toContain('runtime.gain.gain.value = channel.isMuted ? 0 : getFaderGain(channel.volume * 100)')
  })

  it('fills the effects-card rail only from its base to the thumb', async () => {
    const [panelSource, styles] = await Promise.all([
      readFile(projectFile('src', 'components', 'SoundEffectsPanel.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'SoundEffectsPanel.css'), 'utf8'),
    ])

    expect(panelSource).toContain("'--effect-card-volume-progress': `${button.volume * 100}%`")
    expect(styles).toContain('var(--effect-card-volume-progress)')
    expect(styles).toContain('rgba(244, 240, 232, 0.24)')
  })

  it('keeps one decimal of precision in the volume sliders', async () => {
    const [trackSource, videoSource, effectsSource, microphoneSource, crossfaderSource, appSource] = await Promise.all([
      readFile(projectFile('src', 'components', 'TrackPlayer.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'VideoTrackPlayer.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'SoundEffectsPanel.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'MicrophoneManagerPanel.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'CrossfaderControl.tsx'), 'utf8'),
      readFile(projectFile('src', 'App.tsx'), 'utf8'),
    ])

    for (const source of [trackSource, videoSource, effectsSource, microphoneSource, crossfaderSource, appSource]) {
      expect(source).toContain('max="1000"')
    }
  })
})
