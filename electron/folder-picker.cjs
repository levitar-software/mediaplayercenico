const { app } = require('electron')
const { execFile } = require('node:child_process')
const path = require('node:path')

function getScriptPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'electron', 'folder-picker.ps1')
    : path.join(__dirname, 'folder-picker.ps1')
}

function showFolderTreeDialog() {
  return new Promise((resolve, reject) => {
    const args = [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-STA',
      '-File',
      getScriptPath(),
    ]

    execFile('powershell.exe', args, { windowsHide: true }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(stderr.trim() || error.message))
        return
      }

      const encodedPath = stdout.trim()

      if (!encodedPath) {
        resolve({ status: 'cancelled' })
        return
      }

      try {
        resolve({
          status: 'selected',
          path: Buffer.from(encodedPath, 'base64').toString('utf8'),
        })
      } catch (decodeError) {
        reject(decodeError)
      }
    })
  })
}

module.exports = {
  showFolderTreeDialog,
}
