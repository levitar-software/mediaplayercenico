const { app } = require('electron')
const { execFile } = require('node:child_process')
const path = require('node:path')

function getScriptPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'electron', 'audio-endpoints.ps1')
    : path.join(__dirname, 'audio-endpoints.ps1')
}

function listCaptureEndpoints() {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', getScriptPath()],
      { windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr.trim() || error.message))
          return
        }

        try {
          const parsed = JSON.parse(stdout.trim() || '[]')
          resolve(Array.isArray(parsed) ? parsed : [parsed])
        } catch (parseError) {
          reject(parseError)
        }
      },
    )
  })
}

module.exports = { listCaptureEndpoints }
