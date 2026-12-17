#!/usr/bin/env node
// Renders the fictional demo clips and covers in web/demo with ffmpeg.
// Each clip is a short animated gradient with its topic name, so the demo plays real video
// without third-party footage. Run once after changing the demo topics; the output is committed.
//   node scripts/demo-media.mjs [path/to/font.otf]
import { mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { topics } from '../src/model.ts'
import { demoClips } from '../src/demo.ts'

const font = process.argv[2] ?? '/usr/share/fonts/opentype/inter/Inter-Bold.otf'
const out = fileURLToPath(new URL('../web/demo/', import.meta.url))
mkdirSync(out, { recursive: true })

// Three palettes per clip slot, so the three videos of a topic look different.
const palettes = [
  ['0x2b5876', '0x4e4376', '0xf2709c'],
  ['0x0f2027', '0x2c5364', '0x45c49c'],
  ['0x42275a', '0x734b6d', '0xf7b267'],
]
const escape = (text) => text.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/:/g, '\\:').replace(/%/g, '\\%')

function run(args) {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' })
  if (result.status !== 0) throw Error('ffmpeg failed')
}

for (const { file, topic, slot } of demoClips()) {
  const [c0, c1, c2] = palettes[slot]
  const name = escape(topics[topic][0])
  const text = (size, y, value, opacity = 1) =>
    `drawtext=fontfile='${font}':text='${value}':fontcolor=white@${opacity}:fontsize=${size}:shadowcolor=black@0.35:shadowy=2:x=(w-tw)/2:y=${y}`
  const filters = [
    text(name.length > 14 ? 28 : 34, 'h*0.28-14*sin(t*2)', name),
    text(18, 'h*0.28+40-14*sin(t*2)', 'Trend Atlas demo', 0.75),
    'format=yuv420p',
  ].join(',')
  run([
    '-f', 'lavfi', '-i', `gradients=s=360x640:r=24:d=3:speed=0.03:c0=${c0}:c1=${c1}:c2=${c2}:nb_colors=3:type=radial:seed=${topic * 3 + slot}`,
    '-vf', filters, '-c:v', 'libx264', '-preset', 'slow', '-crf', '31', '-tune', 'animation',
    '-movflags', '+faststart', '-an', out + file + '.mp4',
  ])
  run(['-ss', '1', '-i', out + file + '.mp4', '-frames:v', '1', '-q:v', '7', out + file + '.jpg'])
}
