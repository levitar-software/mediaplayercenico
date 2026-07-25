import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const projectFile = (...segments: string[]) => path.join(process.cwd(), ...segments)

describe('Video Player context menu', () => {
  it('toggles the current-session blackout preference from the Video Player icon', async () => {
    const appSource = await readFile(projectFile('src', 'App.tsx'), 'utf8')

    expect(appSource).toContain('videoPlayerContextMenu')
    expect(appSource).toContain('onContextMenu={handleVideoPlayerContextMenu}')
    expect(appSource).toContain('<span>Pano Preto</span>')
    expect(appSource).toContain('app-midi-switch-track')
    expect(appSource).toContain('checked={isCurrentProjectorBlackoutRemoved}')
    expect(appSource).toContain('window.playerDesktop.setIdleProjectionSuppressed(nextValue)')
  })

  it('keeps the Pano Preto menu compact with the switch beside its label', async () => {
    const styles = await readFile(projectFile('src', 'App.css'), 'utf8')
    const menuRule = styles.match(/\.video-player-context-menu\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''
    const switchRule = styles.match(/\.video-player-context-switch\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''

    expect(menuRule).toContain('min-width: 170px')
    expect(switchRule).toContain('justify-content: center')
    expect(switchRule).toContain('gap: 10px')
  })
})
