import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const projectFile = (...segments: string[]) => path.join(process.cwd(), ...segments)

describe('startup version and help credits', () => {
  it('keeps the splash visible in the taskbar, focused, and versioned', async () => {
    const [mainSource, splashSource] = await Promise.all([
      readFile(projectFile('electron', 'main.cjs'), 'utf8'),
      readFile(projectFile('electron', 'splash.html'), 'utf8'),
    ])

    expect(mainSource).toContain('skipTaskbar: false')
    expect(mainSource).toContain('splashWindow.focus()')
    expect(mainSource).toContain("APP_WINDOW_TITLE = 'Media Player Show v1.4 Beta'")
    expect(splashSource).toContain('Media Player Show v1.4 Beta')
    expect(splashSource).toContain('--accent: #1d66f2')
  })

  it('shows the startup status text below the loading bar', async () => {
    const splashSource = await readFile(projectFile('electron', 'splash.html'), 'utf8')

    expect(splashSource.indexOf('class="progress-button"')).toBeLessThan(
      splashSource.indexOf('id="status"'),
    )
  })

  it('keeps the startup status text without a frame', async () => {
    const splashSource = await readFile(projectFile('electron', 'splash.html'), 'utf8')
    const statusStyles = splashSource.match(/\.status-field\s*\{([\s\S]*?)\n\s*\}/)?.[1] ?? ''

    expect(statusStyles).not.toContain('border:')
    expect(statusStyles).not.toContain('background:')
    expect(statusStyles).not.toContain('box-shadow:')
  })

  it('exposes the approved credits from Menu > Ajuda', async () => {
    const [appSource, playlistSource, preloadSource] = await Promise.all([
      readFile(projectFile('src', 'App.tsx'), 'utf8'),
      readFile(projectFile('src', 'components', 'Playlist.tsx'), 'utf8'),
      readFile(projectFile('electron', 'preload.cjs'), 'utf8'),
    ])

    expect(playlistSource).toContain('onOpenHelp')
    expect(playlistSource).toContain('Ajuda')
    expect(appSource).toContain('Desenvolvido por Guto Oliveira')
    expect(appSource).toContain('19993656687')
    expect(appSource).toContain('guto.teatro@gmail.com')
    expect(preloadSource).toContain('openExternalLink')
  })
})
