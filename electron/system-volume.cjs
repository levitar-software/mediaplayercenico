const { app } = require('electron')
const { execFile } = require('node:child_process')
const path = require('node:path')

function getScriptPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'electron', 'system-volume.ps1')
    : path.join(__dirname, 'system-volume.ps1')
}

function runVolumeScript(action, value) {
  return new Promise((resolve, reject) => {
    const args = [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      getScriptPath(),
      '-Action',
      action,
    ]

    if (typeof value === 'number') {
      args.push('-Value', String(value))
    }

    execFile('powershell.exe', args, { windowsHide: true }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(stderr.trim() || error.message))
        return
      }

      const parsedVolume = Number.parseInt(stdout.trim(), 10)

      if (!Number.isFinite(parsedVolume)) {
        reject(new Error('Invalid system volume response'))
        return
      }

      resolve(Math.max(0, Math.min(100, parsedVolume)))
    })
  })
}

function getSystemVolume() {
  return runVolumeScript('get')
}

function setSystemVolume(volume) {
  return runVolumeScript('set', volume)
}

module.exports = {
  getSystemVolume,
  setSystemVolume,
}
