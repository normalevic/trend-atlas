// Photo-like scenes for the fictional demo covers, drawn as SVG (360 × 640, the TikTok cover shape).
// Each scene is built from a few layers: sky, distant shapes, a subject, soft light, grain and a
// TikTok-style caption. scripts/demo-media.mjs renders them in Chrome and turns them into clips.

const W = 360, H = 640

// Small deterministic random generator, so every render draws the same scene.
function random(seed) {
  let s = seed * 9301 + 49297
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280)
}

const sky = (id, stops) =>
  `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient></defs>
   <rect width="${W}" height="${H}" fill="url(#${id})"/>`

const glow = (x, y, r, color, opacity = 1) =>
  `<circle cx="${x}" cy="${y}" r="${r * 3}" fill="${color}" opacity="${0.25 * opacity}" filter="url(#blur-xl)"/>
   <circle cx="${x}" cy="${y}" r="${r * 1.6}" fill="${color}" opacity="${0.45 * opacity}" filter="url(#blur-l)"/>
   <circle cx="${x}" cy="${y}" r="${r}" fill="${color}" opacity="${opacity}" filter="url(#blur-s)"/>`

function bokeh(seed, count, colors, { top = 0, bottom = H, min = 6, max = 26, opacity = 0.55 } = {}) {
  const r = random(seed)
  return Array.from({ length: count }, () => {
    const radius = min + r() * (max - min)
    return `<circle cx="${r() * W}" cy="${top + r() * (bottom - top)}" r="${radius}" fill="${colors[Math.floor(r() * colors.length)]}" opacity="${opacity * (0.4 + r() * 0.6)}" filter="url(#blur-m)"/>`
  }).join('')
}

function ridge(seed, base, amplitude, color, { blur = '', steps = 9 } = {}) {
  const r = random(seed)
  const points = Array.from({ length: steps + 1 }, (_, i) => `${(i / steps) * W},${base - r() * amplitude}`)
  return `<polygon points="0,${H} ${points.join(' ')} ${W},${H}" fill="${color}" ${blur ? `filter="url(#${blur})"` : ''}/>`
}

// A row of buildings with lit windows.
function skyline(seed, base, { color = '#0d1220', lit = '#ffcf7a', height = [60, 220], litShare = 0.35, width = [26, 60] } = {}) {
  const r = random(seed)
  let x = -10, out = ''
  while (x < W) {
    const w = width[0] + r() * (width[1] - width[0]), h = height[0] + r() * (height[1] - height[0])
    out += `<rect x="${x}" y="${base - h}" width="${w}" height="${h + H}" fill="${color}"/>`
    for (let wy = base - h + 10; wy < base - 8; wy += 14)
      for (let wx = x + 5; wx < x + w - 8; wx += 10)
        if (r() < litShare) out += `<rect x="${wx}" y="${wy}" width="5" height="7" fill="${lit}" opacity="${0.5 + r() * 0.5}"/>`
    x += w + 2
  }
  return out
}

// Old-town facades with pitched roofs, the European street look.
function facades(seed, base, palette, { roof = '#5b2c22', height = [180, 260] } = {}) {
  const r = random(seed)
  let x = -6, out = ''
  while (x < W) {
    const w = 64 + r() * 30, h = height[0] + r() * (height[1] - height[0]), c = palette[Math.floor(r() * palette.length)]
    out += `<rect x="${x}" y="${base - h}" width="${w}" height="${h + 40}" fill="${c}"/>`
    out += `<polygon points="${x - 3},${base - h} ${x + w / 2},${base - h - 34 - r() * 20} ${x + w + 3},${base - h}" fill="${roof}"/>`
    for (let wy = base - h + 22; wy < base - 40; wy += 46)
      for (let wx = x + 12; wx < x + w - 18; wx += 26)
        out += `<rect x="${wx}" y="${wy}" width="14" height="24" rx="2" fill="#2a3442" opacity="0.85"/><rect x="${wx}" y="${wy}" width="14" height="5" fill="#fff" opacity="0.18"/>`
    out += `<rect x="${x + w / 2 - 10}" y="${base - 38}" width="20" height="38" rx="9" fill="#3b2a22"/>`
    x += w
  }
  return out
}

const rain = (seed, count) => {
  const r = random(seed)
  return Array.from({ length: count }, () => {
    const x = r() * W, y = r() * H, l = 12 + r() * 22
    return `<line x1="${x}" y1="${y}" x2="${x - 4}" y2="${y + l}" stroke="#cfe3ff" stroke-width="1.2" opacity="${0.15 + r() * 0.35}"/>`
  }).join('')
}

const emoji = (char, x, y, size, rotate = 0) =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" dominant-baseline="central" transform="rotate(${rotate} ${x} ${y})" font-family="Noto Color Emoji" filter="url(#shadow)">${char}</text>`

const wheel = (x, y, radius, color) => {
  const spokes = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2
    return `<line x1="${x}" y1="${y}" x2="${x + Math.cos(a) * radius}" y2="${y + Math.sin(a) * radius}" stroke="${color}" stroke-width="1.5" opacity="0.8"/>
      <circle cx="${x + Math.cos(a) * radius}" cy="${y + Math.sin(a) * radius}" r="5" fill="${['#ff6b9a', '#ffd166', '#7bdff2'][i % 3]}" filter="url(#blur-s)"/>`
  }).join('')
  return `<circle cx="${x}" cy="${y}" r="${radius}" fill="none" stroke="${color}" stroke-width="3"/>${spokes}
    <line x1="${x}" y1="${y}" x2="${x - 50}" y2="${H}" stroke="${color}" stroke-width="5"/><line x1="${x}" y1="${y}" x2="${x + 50}" y2="${H}" stroke="${color}" stroke-width="5"/>`
}

const tramFront = (x, y, scale, body = '#d8262e') =>
  `<g transform="translate(${x} ${y}) scale(${scale})" filter="url(#shadow)">
    <rect x="-70" y="-120" width="140" height="190" rx="26" fill="${body}"/>
    <rect x="-56" y="-100" width="112" height="78" rx="12" fill="#1c2a3a"/><rect x="-56" y="-100" width="112" height="20" rx="10" fill="#fff" opacity="0.15"/>
    <rect x="-40" y="-116" width="80" height="12" rx="4" fill="#111"/><text x="0" y="-107" font-size="9" fill="#ffb347" text-anchor="middle" font-family="Inter" font-weight="700">1 · LUXEXPO</text>
    ${glow(-44, 30, 9, '#fff6d0')}${glow(44, 30, 9, '#fff6d0')}
    <rect x="-70" y="52" width="140" height="10" fill="#222"/></g>`

const train = (y) =>
  `<g filter="url(#blur-s)" opacity="0.95"><rect x="-20" y="${y}" width="420" height="46" rx="12" fill="#1a1d29"/>
   ${Array.from({ length: 9 }, (_, i) => `<rect x="${i * 46}" y="${y + 9}" width="30" height="16" rx="3" fill="#ffd98a" opacity="0.85"/>`).join('')}</g>`

// Caption styles that creators use on covers: outlined white text, white boxes, or a yellow highlight.
function caption(text, style, y) {
  const words = text.split(' ')
  const lines = []
  for (const w of words) {
    const last = lines.at(-1)
    if (last && (last + ' ' + w).length <= 16) lines[lines.length - 1] = last + ' ' + w
    else lines.push(w)
  }
  const css = {
    outline: 'color:#fff;-webkit-text-stroke:7px #000;paint-order:stroke fill;text-shadow:0 2px 10px rgba(0,0,0,.5)',
    box: 'color:#111;background:#fff;padding:4px 12px;border-radius:10px;box-decoration-break:clone;-webkit-box-decoration-break:clone',
    highlight: 'color:#111;background:#ffe14d;padding:4px 12px;border-radius:8px;box-decoration-break:clone;-webkit-box-decoration-break:clone',
  }[style]
  return `<div style="position:absolute;left:0;right:0;top:${y}px;text-align:center;font:800 30px/1.32 Inter,sans-serif;letter-spacing:-.3px">
    <span style="${css}">${lines.map(escapeHtml).join('<br>')}</span></div>`
}
const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// One scene per demo video: [topic][slot]. Each returns the SVG layers behind the caption.
export const scenes = [
  // Travel
  [
    () => sky('s', [[0, '#0b1026'], [0.6, '#27305a'], [1, '#4d3b63']]) + bokeh(1, 30, ['#ffcf7a', '#ff9e6d', '#9ad0ff'], { top: 260, bottom: 520 }) +
      `<rect x="20" y="70" width="320" height="420" rx="40" fill="none" stroke="#2b2f3f" stroke-width="40"/>` + train(470) + emoji('☕', 270, 560, 70, -8),
    () => sky('s', [[0, '#8ec5ff'], [0.55, '#ffe6c7'], [1, '#f3c89b']]) + glow(90, 170, 34, '#fff4cf') +
      ridge(2, 360, 70, '#7fa6a2', { blur: 'blur-s' }) + facades(3, 520, ['#f2d7b6', '#e8b796', '#f6e7c9', '#d9a382'], { height: [100, 150] }) + ridge(4, 600, 30, '#5c7a4a'),
    () => sky('s', [[0, '#2a1b4a'], [0.45, '#ff7a59'], [0.7, '#ffc36b'], [1, '#3b2a2a']]) + glow(180, 330, 40, '#ffe7a8') +
      ridge(5, 380, 60, '#3a2440', { blur: 'blur-s' }) +
      `<polygon points="150,640 175,360 185,360 210,640" fill="#2c2228"/><polygon points="40,640 177,360 183,360 320,640" fill="#4a3a3a" opacity="0.6"/>
       ${Array.from({ length: 10 }, (_, i) => `<rect x="${180 - 12 - i * 9}" y="${370 + i * i * 2.6}" width="${24 + i * 18}" height="${2 + i * 0.6}" fill="#1d1517"/>`).join('')}`,
  ],
  // Sights
  [
    () => sky('s', [[0, '#141c3c'], [0.5, '#6a4d8f'], [1, '#f19c79']]) + skyline(6, 470, { color: '#1b1630', height: [80, 200] }) +
      `<polygon points="176,180 184,180 196,470 164,470" fill="#1b1630"/>` + glow(180, 176, 4, '#ff5a5a') + ridge(7, 620, 20, '#0e0b18'),
    () => sky('s', [[0, '#cfe8c6'], [1, '#4f7d4a']]) + bokeh(8, 26, ['#eaffd6', '#fff3b0'], { opacity: 0.6, max: 34 }) +
      Array.from({ length: 7 }, (_, i) => `<rect x="${i * 56 - 10}" y="0" width="${10 + (i % 3) * 6}" height="640" fill="#2e3f25" opacity="${0.45 + (i % 2) * 0.3}" filter="url(#blur-s)"/>`).join('') +
      `<polygon points="120,640 170,380 190,380 260,640" fill="#c9a77a" opacity="0.85"/>` + emoji('🥾', 250, 560, 60, 12),
    () => sky('s', [[0, '#ff9a5a'], [0.5, '#ffd29a'], [1, '#6d4c6f']]) + glow(240, 300, 46, '#fff1b8') +
      ridge(9, 380, 80, '#9b6b7a', { blur: 'blur-s' }) + ridge(10, 470, 90, '#5d3f5a') + ridge(11, 580, 70, '#2a1e2e') + emoji('📸', 90, 540, 64, -10),
  ],
  // Life in Europe
  [
    () => sky('s', [[0, '#bfe0ff'], [1, '#fff1dc']]) + glow(280, 120, 30, '#fff8dd') + facades(12, 470, ['#e9c49a', '#d98e73', '#f4dcb8', '#b8c7a3']) +
      `<rect x="0" y="470" width="360" height="170" fill="#7a5a48"/><rect x="0" y="470" width="360" height="10" fill="#4a3428"/>` +
      Array.from({ length: 9 }, (_, i) => `<line x1="${i * 45}" y1="480" x2="${i * 45 - 20}" y2="640" stroke="#2a1d16" stroke-width="3"/>`).join('') + emoji('☕', 110, 560, 70) + emoji('🥐', 250, 575, 60, 15),
    () => sky('s', [[0, '#a9d6ff'], [1, '#fbe6c2']]) + facades(13, 330, ['#f0d2a8', '#e3a587', '#cfd8b5']) +
      [0, 1, 2].map(i => `<g transform="translate(${i * 125 - 10} 330)"><path d="M0 0 h120 v40 q-10 14 -20 0 q-10 14 -20 0 q-10 14 -20 0 q-10 14 -20 0 q-10 14 -20 0 q-10 14 -20 0z" fill="${['#e63946', '#2a9d8f', '#f4a261'][i]}"/><path d="M20 0 v40 M60 0 v40 M100 0 v40" stroke="#fff" stroke-width="16" opacity="0.85"/></g>`).join('') +
      `<rect x="0" y="420" width="360" height="220" fill="#8a6a50"/>` + emoji('🍅', 70, 470, 54) + emoji('🍋', 150, 480, 50) + emoji('🧀', 240, 470, 58) + emoji('💐', 310, 490, 56) + emoji('🥖', 180, 570, 80, -20),
    () => sky('s', [[0, '#ffd6a5'], [1, '#ff9f80']]) + glow(60, 140, 28, '#fff2c4') + facades(14, 560, ['#f6bd60', '#f28482', '#84a59d', '#f7ede2', '#a3c4f3'], { height: [240, 320] }) +
      `<rect x="0" y="560" width="360" height="80" fill="#6b5245"/>` + Array.from({ length: 6 }, (_, i) => `<circle cx="${30 + i * 62}" cy="560" r="20" fill="#3f6b3a" filter="url(#blur-s)"/>`).join(''),
  ],
  // Expats & Immigration
  [
    () => sky('s', [[0, '#f5efe6'], [1, '#d9cbb8']]) + `<rect x="190" y="90" width="140" height="220" fill="#cfe6ff"/><rect x="190" y="90" width="140" height="220" fill="none" stroke="#fff" stroke-width="10"/><line x1="260" y1="90" x2="260" y2="310" stroke="#fff" stroke-width="8"/>` +
      `<polygon points="190,310 330,310 300,640 60,640" fill="#fff7d6" opacity="0.5" filter="url(#blur-m)"/><rect x="0" y="470" width="360" height="170" fill="#b08a64"/>` +
      `<rect x="40" y="380" width="120" height="100" fill="#c08f5a"/><rect x="40" y="380" width="120" height="16" fill="#a27445"/><rect x="70" y="300" width="90" height="80" fill="#cf9d66"/><rect x="190" y="420" width="110" height="70" fill="#b98550"/>` + emoji('🔑', 250, 380, 46, 20),
    () => sky('s', [[0, '#cfd9df'], [1, '#e2ebf0']]) + skyline(15, 640, { color: '#d9c7b0', lit: '#5e7f99', height: [500, 560], litShare: 0.9, width: [170, 190] }) +
      `<rect x="20" y="300" width="140" height="18" fill="#3b3b3b"/><rect x="200" y="300" width="140" height="18" fill="#3b3b3b"/>` +
      Array.from({ length: 12 }, (_, i) => `<rect x="${24 + i * 12 + (i > 5 ? 72 : 0)}" y="318" width="4" height="70" fill="#3b3b3b"/>`).join('') + emoji('👋', 90, 250, 70, -12) + emoji('🪴', 270, 260, 56),
    () => sky('s', [[0, '#3d405b'], [1, '#2b2d42']]) + `<rect x="30" y="230" width="300" height="300" rx="24" fill="#c1121f"/><rect x="44" y="244" width="272" height="272" rx="18" fill="#2b2d42"/>` +
      emoji('🧸', 110, 320, 70, -10) + emoji('📷', 240, 310, 60, 8) + emoji('🧣', 120, 440, 70, 6) + emoji('📚', 245, 440, 64) + emoji('🫖', 180, 380, 52),
  ],
  // Culture Shock
  [
    () => sky('s', [[0, '#a8dadc'], [1, '#f1faee']]) + facades(16, 600, ['#e9d8a6', '#94d2bd', '#ee9b00', '#ca6702'], { height: [330, 420] }) +
      `<g filter="url(#shadow)"><rect x="34" y="420" width="150" height="70" rx="22" fill="#fff"/><text x="109" y="465" font-family="Inter" font-weight="800" font-size="28" text-anchor="middle" fill="#1d3557">Bonjour!</text>
       <rect x="180" y="500" width="150" height="70" rx="22" fill="#00a1de"/><text x="255" y="545" font-family="Inter" font-weight="800" font-size="30" text-anchor="middle" fill="#fff">Moien!</text></g>`,
    () => sky('s', [[0, '#5a3e2b'], [1, '#2e1f15']]) + `<circle cx="180" cy="420" r="160" fill="#8b5e3c" filter="url(#blur-s)"/>` + bokeh(17, 14, ['#ffcf8a'], { top: 0, bottom: 260, opacity: 0.5 }) +
      emoji('☕', 130, 400, 96) + emoji('🥐', 250, 450, 76, 20) + emoji('🧾', 250, 340, 50, -15) + emoji('🕐', 90, 520, 44),
    () => sky('s', [[0, '#ffafcc'], [1, '#a2d2ff']]) + bokeh(18, 22, ['#ffffff', '#ffc8dd'], { opacity: 0.6, max: 40 }) +
      emoji('👋', 100, 420, 84, -15) + emoji('🙇', 260, 400, 76) + emoji('😘', 180, 540, 80, 10),
  ],
  // City Life
  [
    () => sky('s', [[0, '#26315c'], [0.6, '#b36a8a'], [1, '#f4b58c']]) + skyline(19, 470, { color: '#2a2540', lit: '#ffd88a', litShare: 0.12 }) +
      `<rect x="0" y="470" width="360" height="170" fill="#3a3346"/><polygon points="150,470 210,470 360,640 0,640" fill="#2d2838"/>` +
      `<line x1="170" y1="470" x2="80" y2="640" stroke="#b5a6c9" stroke-width="3"/><line x1="190" y1="470" x2="280" y2="640" stroke="#b5a6c9" stroke-width="3"/>` + glow(330, 520, 6, '#ffe0a0'),
    () => sky('s', [[0, '#0b0f1d'], [1, '#1e2238']]) + bokeh(20, 40, ['#ffb347', '#ff6b6b', '#7bdff2', '#fff3b0'], { top: 120, bottom: 600, max: 30, opacity: 0.7 }) +
      skyline(21, 560, { color: '#0d1020', litShare: 0.25 }) + [40, 160, 300].map(x => `<rect x="${x}" y="380" width="6" height="260" fill="#14182a"/>` + glow(x + 3, 380, 9, '#ffd27a')).join(''),
    () => sky('s', [[0, '#101826'], [1, '#283146']]) + rain(22, 120) + bokeh(23, 18, ['#ff5e5e', '#ffd166'], { top: 300, bottom: 600, opacity: 0.5 }) +
      `<rect x="60" y="250" width="12" height="390" fill="#5c677d"/><rect x="40" y="200" width="70" height="70" rx="35" fill="#2ec4b6" filter="url(#shadow)"/><text x="75" y="247" font-family="Inter" font-weight="800" font-size="40" text-anchor="middle" fill="#fff">H</text>` + tramFront(240, 520, 0.9, '#3d5a80'),
  ],
  // Luxembourg
  [
    () => sky('s', [[0, '#0b0820'], [1, '#2c1a4a']]) + bokeh(24, 34, ['#ff6b9a', '#ffd166', '#7bdff2'], { top: 300, bottom: 640, opacity: 0.75, max: 22 }) +
      wheel(180, 300, 130, '#e8e8ff') + emoji('🎡', 300, 560, 56) + emoji('🍭', 60, 560, 50, -10),
    () => sky('s', [[0, '#9ad1ff'], [1, '#e9f5ff']]) + skyline(25, 430, { color: '#8fa3b8', lit: '#cfe3f5', litShare: 0.5, height: [120, 260] }) +
      `<rect x="0" y="430" width="360" height="210" fill="#5d646e"/>` + tramFront(180, 520, 1.25) + emoji('🆓', 300, 140, 54),
    () => sky('s', [[0, '#cde7ff'], [1, '#ffffff']]) + glow(70, 110, 30, '#fff9d8') + skyline(26, 470, { color: '#6c8aa6', lit: '#d9f0ff', litShare: 0.8, height: [180, 340], width: [50, 80] }) +
      `<path d="M0 470 Q180 420 360 470 L360 488 Q180 440 0 488Z" fill="#d1242f"/>` + Array.from({ length: 7 }, (_, i) => `<rect x="${20 + i * 50}" y="${470 - (i > 0 && i < 6 ? 30 : 0)}" width="8" height="170" fill="#b81f29"/>`).join('') +
      `<rect x="0" y="560" width="360" height="80" fill="#8ab17d"/>` + emoji('🥗', 290, 580, 56),
  ],
  // Comedy
  [
    () => sky('s', [[0, '#1d2433'], [1, '#0f141f']]) + `<rect x="40" y="250" width="280" height="180" rx="14" fill="#1b1f2b" stroke="#3a4152" stroke-width="8"/>` +
      `<rect x="52" y="262" width="256" height="156" rx="6" fill="#9ec5ff" opacity="0.9"/>${[0, 1, 2, 3].map(i => `<rect x="${60 + (i % 2) * 125}" y="${270 + Math.floor(i / 2) * 72}" width="115" height="64" rx="6" fill="${['#c8d6e5', '#a4b0be', '#dfe4ea', '#b8c6db'][i]}"/>`).join('')}` +
      `<polygon points="20,430 340,430 360,470 0,470" fill="#2a3040"/>` + glow(180, 340, 60, '#9ec5ff', 0.3) + emoji('😩', 270, 520, 90, 8) + emoji('📧', 90, 540, 60, -12),
    () => sky('s', [[0, '#ffcad4'], [1, '#f4acb7']]) + bokeh(27, 16, ['#ffffff'], { opacity: 0.5, max: 36 }) +
      emoji('🛍️', 110, 420, 90, -12) + emoji('🛍️', 250, 440, 84, 10) + emoji('🧾', 180, 540, 70, -5) + emoji('😅', 180, 300, 70),
    () => sky('s', [[0, '#5c6b7a'], [1, '#2f3b47']]) + facades(28, 560, ['#8d99ae', '#adb5bd', '#6c757d'], { roof: '#343a40', height: [260, 330] }) +
      rain(29, 260) + `<rect x="0" y="560" width="360" height="80" fill="#3c4650"/>` + emoji('☔', 180, 520, 110) + emoji('🙃', 300, 200, 50),
  ],
]

const captionStyles = ['outline', 'box', 'highlight']

export function coverHtml(topic, slot, title) {
  const svg = scenes[topic][slot]()
  const style = captionStyles[(topic + slot) % 3]
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:#000}
    svg{position:absolute;inset:0}
  </style></head><body>
  <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <filter id="blur-s"><feGaussianBlur stdDeviation="1.4"/></filter>
      <filter id="blur-m" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
      <filter id="blur-l" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>
      <filter id="blur-xl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="30"/></filter>
      <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="6" stdDeviation="6" flood-opacity="0.35"/></filter>
      <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${topic * 3 + slot}"/><feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0.10 0"/></filter>
      <radialGradient id="vignette" cx="50%" cy="45%" r="75%"><stop offset="60%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.45"/></radialGradient>
    </defs>
    ${svg}
    <rect width="${W}" height="${H}" filter="url(#grain)"/>
    <rect width="${W}" height="${H}" fill="url(#vignette)"/>
  </svg>
  ${caption(title, style, 92)}
  </body></html>`
}
