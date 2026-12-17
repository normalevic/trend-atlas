#!/usr/bin/env node
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs, styleText } from 'node:util'

const root = fileURLToPath(new URL('../', import.meta.url))
const { version, type, engines, scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const usage = `Trend Atlas ${version}

  trend-atlas init [directory] [--demo]

  Installs the prebuilt app into a new directory (default: trend-atlas).
  Pass --demo to start the dashboard with fictional data on localhost.
`

const bundledFiles = [
  'LICENSE', 'THIRD_PARTY_NOTICES.md', 'watch', 'scripts/schedule.mjs',
  'web/index.html', 'web/dist/app.js', 'web/dist/app.css',
  'web/favicon.svg', 'web/favicon-32.png', 'web/apple-touch-icon.png',
]

function install(directory) {
  const target = resolve(directory)
  const demoFiles = readdirSync(join(root, 'web/demo')).filter(name => /\.(mp4|jpg)$/.test(name)).map(name => 'web/demo/' + name)
  const sourceFiles = readdirSync(join(root, 'src'), { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.ts'))
    .map(entry => 'src/' + entry.name)
  const localScripts = Object.fromEntries(['start', 'start:demo', 'collect', 'config:check', 'schedule']
    .map(name => [name, scripts[name]]))
  const manifest = { name: 'trend-atlas-local', version, private: true, type, engines, scripts: localScripts }
  // Read every input first and create package.json last so an incomplete install cannot be started with npm.
  const inputs = new Map([...bundledFiles, ...demoFiles, ...sourceFiles].map(name => [name, readFileSync(join(root, name))]))
  inputs.set('.env', readFileSync(join(root, '.env.example')))
  inputs.set('trend-atlas.config.json', readFileSync(join(root, 'trend-atlas.config.example.json')))
  inputs.set('.gitignore', '.env\n.env.*\ntrend-atlas.config*.json\ndata/\n*.sqlite*\n*.log\n')
  inputs.set('package.json', JSON.stringify(manifest, null, 2) + '\n')

  try {
    mkdirSync(target, { mode: 0o700 })
  } catch (error) {
    if (error.code === 'EEXIST') throw Error('Choose a new directory. This path already exists.')
    throw error
  }
  for (const [name, contents] of inputs) {
    const destination = join(target, name)
    mkdirSync(dirname(destination), { recursive: true })
    const mode = name === '.env' ? 0o600 : name === 'watch' ? 0o755 : 0o644
    writeFileSync(destination, contents, { flag: 'wx', mode })
  }
  return target
}

try {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    demo: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
  } })
  const [command = 'init', directory = 'trend-atlas'] = positionals
  if (values.version) console.log(version)
  else if (values.help || command === 'help') console.log(usage)
  else {
    if (command !== 'init' || positionals.length > 2) throw Error(usage)
    if (Number(process.versions.node.split('.')[0]) < 24) throw Error('Install Node.js 24 or later.')
    const target = install(directory)
    console.log(styleText(['bold', 'cyan'], 'Trend Atlas ' + version + ' is ready'))
    console.log('  Folder      ' + JSON.stringify(target))
    console.log('  Demo        npm run start:demo')
    console.log('  Live feed   Edit .env and trend-atlas.config.json, then run npm run collect and npm start')
    if (values.demo) {
      const result = spawnSync(process.execPath, [join(target, 'src/main.ts'), 'serve-demo'], {
        cwd: target, stdio: 'inherit', env: { ...process.env, TREND_HOST: '127.0.0.1' },
      })
      if (result.error) throw result.error
      process.exitCode = result.status ?? (result.signal === 'SIGINT' ? 130 : 1)
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
