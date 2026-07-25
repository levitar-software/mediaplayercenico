import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const projectFile = (...segments: string[]) => path.join(process.cwd(), ...segments)

describe('projection and playlist assignment highlights', () => {
  it('uses 15 seconds for the long fade in both audio and video players', async () => {
    const [audioPlayerSource, videoPlayerSource] = await Promise.all([
      readFile(projectFile('src', 'components', 'TrackPlayer.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'VideoTrackPlayer.tsx'), 'utf8'),
    ])

    expect(audioPlayerSource).toContain('onClick={() => handleQuickFade(15)}')
    expect(videoPlayerSource).toContain('onClick={() => handleQuickFade(15)}')
  })

  it('gives the projector button the active treatment while a projection is active', async () => {
    const [playerSource, styles] = await Promise.all([
      readFile(projectFile('src', 'components', 'VideoTrackPlayer.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'TrackPlayer.css'), 'utf8'),
    ])

    expect(playerSource).toContain('icon-projector-button ${isProjectionActive ? \'is-active\' : \'\'}')
    expect(playerSource).toContain('icon-blackout-button ${isProjectionActive || isManualProjectionBlackout ? \'is-active\' : \'\'}')
    expect(styles).toMatch(/\.icon-projector-button\.is-active\s*\{[\s\S]*background: rgba\(255, 158, 84, 0\.16\)/)
  })

  it('keeps assigned playlist rows green without a green outline', async () => {
    const styles = await readFile(projectFile('src', 'components', 'Playlist.css'), 'utf8')
    const assignedRowRule = styles.match(/\.playlist-row\.is-assigned-to-track\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''

    expect(assignedRowRule).toContain('rgba(87, 214, 115, 0.085)')
    expect(assignedRowRule).not.toContain('border-color: rgba(87, 214, 115')
    expect(assignedRowRule).not.toContain('box-shadow:')
  })

  it('centers the Video Player fade label using the shared two-part button layout', async () => {
    const playerSource = await readFile(projectFile('src', 'components', 'VideoTrackPlayer.tsx'), 'utf8')

    expect(playerSource).toContain('<span className="fade-button-label">{fadeLabel}</span>')
    expect(playerSource).toContain('<span className="fade-button-duration">({fadeSeconds}s)</span>')
  })

  it('gives only the Video Player a slightly taller preview while keeping the track height unchanged', async () => {
    const styles = await readFile(projectFile('src', 'components', 'TrackPlayer.css'), 'utf8')

    expect(styles).not.toMatch(/\.track-panel-video:not\(\.is-image-player\)\s*\{[\s\S]*height:/)
    expect(styles).toMatch(/\.track-panel-video:not\(\.is-image-player\) \.video-stage\s*\{[\s\S]*height: 279px;/)
  })

  it('slightly widens the Video Player preview without widening its track', async () => {
    const styles = await readFile(projectFile('src', 'components', 'TrackPlayer.css'), 'utf8')

    expect(styles).toMatch(/\.track-panel-video:not\(\.is-image-player\) \.video-preview-crop-frame\s*\{[\s\S]*scale\(1\.08\)/)
  })

  it('uses compact controls only in the Video Player', async () => {
    const styles = await readFile(projectFile('src', 'components', 'TrackPlayer.css'), 'utf8')

    expect(styles).toMatch(/\.track-panel-video:not\(\.is-image-player\) \.icon-button\s*\{[\s\S]*width: 34px;/)
    expect(styles).toMatch(/\.track-panel-video:not\(\.is-image-player\) \.controls-row button\s*\{[\s\S]*min-height: 34px;/)
    expect(styles).toMatch(/\.track-panel-video:not\(\.is-image-player\) \.speed-toggle-button\s*\{[\s\S]*min-width: 38px;/)
    expect(styles).toMatch(/\.track-panel-video:not\(\.is-image-player\) :is\(\.volume-toggle-button, \.fade-button\)\s*\{[\s\S]*width: 94px;/)
  })
})
