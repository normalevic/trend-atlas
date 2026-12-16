import { mkdirSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const label = 'local.trend-atlas.daily'
const file = join(homedir(), 'Library', 'LaunchAgents', label + '.plist')
const xml = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const plist = `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>
<key>Label</key><string>${label}</string><key>ProgramArguments</key><array><string>${xml(process.execPath)}</string><string>${xml(join(root, 'src/main.ts'))}</string><string>due</string></array>
<key>RunAtLoad</key><true/><key>StartInterval</key><integer>300</integer>
<key>StandardErrorPath</key><string>${xml(join(root, 'data', 'schedule-error.log'))}</string></dict></plist>`
function ctl(args) {
  execFileSync('/bin/launchctl', args, { stdio: 'pipe' })
}
try {
  const cmd = process.argv[2] || 'install'
  if (cmd === 'print') {
    console.log(plist)
    process.exit(0)
  }
  if (process.platform !== 'darwin')
    throw Error('The launchd scheduler is available on macOS only.')
  const domain = 'gui/' + process.getuid()
  if (cmd === 'remove') {
    if (existsSync(file)) {
      try {
        ctl(['bootout', domain, file])
      } catch {}
      unlinkSync(file)
    }
    console.log('Schedule removed.')
  } else if (cmd === 'install') {
    if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'))
    if (
      !(process.env.TREND_PROVIDER === 'tikhub'
        ? process.env.TIKHUB_API_KEY
        : process.env.APIFY_TOKEN)
    )
      throw Error('Save the provider key in the local .env first.')
    mkdirSync(dirname(file), { recursive: true })
    mkdirSync(join(root, 'data'), { recursive: true })
    if (existsSync(file)) {
      try {
        ctl(['bootout', domain, file])
      } catch {}
    }
    writeFileSync(file, plist, { mode: 0o600 })
    ctl(['bootstrap', domain, file])
    console.log(
      'Schedule installed. Checks every 5 minutes, collects after 06:00 UTC.',
    )
  } else throw Error('schedule install | remove | print')
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
