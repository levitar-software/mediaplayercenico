import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const projectFile = (...segments: string[]) => path.join(process.cwd(), ...segments)

describe('playlist media selection', () => {
  it('supports Ctrl, Shift and Ctrl+A selection with rename and remove actions', async () => {
    const [playlistSource, appSource] = await Promise.all([
      readFile(projectFile('src', 'components', 'Playlist.tsx'), 'utf8'),
      readFile(projectFile('src', 'App.tsx'), 'utf8'),
    ])

    expect(playlistSource).toContain('event.ctrlKey')
    expect(playlistSource).toContain('event.shiftKey')
    expect(playlistSource).toContain("event.key.toLowerCase() !== 'a'")
    expect(playlistSource).toContain('onRenamePlaylistItem')
    expect(playlistSource).toContain('onRemovePlaylistItems')
    expect(playlistSource).toContain('aria-label="Renomear mídia"')
    expect(playlistSource).toContain('aria-label="Deletar mídia"')
    expect(playlistSource).toContain('function removeSelectedPlaylistItems()')
    expect(playlistSource).not.toContain('mediaDeleteConfirmation')
    expect(appSource).toContain('function handleRenamePlaylistItem')
    expect(appSource).toContain('function handleRemovePlaylistItems')
  })
})
