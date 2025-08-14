import './style.css'
import { decodePgnFrame } from './j1939Map'
import { decodeWithCatalog, setRuntimeCatalogFromJson, getCatalog } from './catalog'

type Severity = 'green' | 'yellow' | 'red'

const el = document.querySelector<HTMLDivElement>('#app')!
el.innerHTML = `
  <div class="container">
    <h1>FaultMate – J1939 Prototype</h1>

    <section class="panel">
      <h2>J1939 DM1 Bytes</h2>
      <label>DM1 payload bytes (hex, no PGN) – 4 lamp bytes + 4*N DTC bytes</label>
      <textarea id="dm1" rows="3" placeholder="00 00 00 00 11 22 33 44"></textarea>
      <button id="parseDm1">Parse DM1</button>
    </section>

    <section class="panel">
      <h2>Results</h2>
      <div id="results" class="results"></div>
    </section>

    <section class="panel">
      <h2>J1939 PGN/SPN Decode</h2>
      <label>PGN (decimal, e.g. 61444)</label>
      <input id="pgn" placeholder="61444" />
      <label>Data bytes (8 bytes hex, LSB first within fields)</label>
      <input id="pgnData" placeholder="00 00 00 00 00 00 00 00" />
      <div style="display:flex; gap:8px; align-items:center; margin:8px 0 0; flex-wrap:wrap;">
        <select id="catalogSelect"></select>
        <span id="catStatus" style="font-size:12px; color:#9aa3b2;">Built-in map</span>
      </div>
      <button id="decodePgn">Decode PGN</button>
      <div id="pgnOut" class="results"></div>
    </section>

    <section class="panel">
      <h2>Decode from CAN ID (29-bit extended)</h2>
      <label>CAN ID (hex, e.g. 0x0CF00400)</label>
      <input id="canId" placeholder="0x0CF00400" />
      <label>Data bytes (8 bytes hex)</label>
      <input id="canData" placeholder="00 00 00 00 00 00 00 00" />
      <div style="display:flex; gap:8px; align-items:center; margin:8px 0; flex-wrap:wrap;">
        <button id="decodeCan">Decode CAN ID</button>
        <select id="exampleSelect"></select>
        <button id="loadExample">Load example</button>
    </div>
      <div id="canMeta" class="results"></div>
    </section>
  </div>
`

function render(results: Array<{ code: string; description: string; severity: Severity }>) {
  const out = document.getElementById('results')!
  out.innerHTML = results
    .map(r => `
      <div class="card ${r.severity}">
        <div class="code">${r.code}</div>
        <div class="desc">${r.description}</div>
      </div>
    `)
    .join('') || '<div class="ok">No faults</div>'
}

function parseHexBytes(text: string): number[] {
  return text
    .replace(/[^0-9a-fA-F]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(h => parseInt(h, 16))
    .filter(n => !Number.isNaN(n))
}

// J1939 DM1
function parseDm1(bytes: number[]): Array<{ code: string; description: string; severity: Severity }> {
  if (bytes.length < 8) return []
  const res: Array<{ code: string; description: string; severity: Severity }> = []
  for (let i = 4; i + 3 < bytes.length; i += 4) {
    const b1 = bytes[i]
    const b2 = bytes[i + 1]
    const b3 = bytes[i + 2]
    const b4 = bytes[i + 3]
    const spn = b1 | (b2 << 8) | ((b3 & 0x1f) << 16)
    const fmi = (b3 >> 5) & 0x1f
    const oc = b4 & 0x7f
    const fmiText = {
      0: 'High', 1: 'Low', 2: 'Intermittent', 3: 'Voltage High', 4: 'Voltage Low', 7: 'Not Responding'
    } as Record<number, string>
    const desc = `SPN ${spn} (${fmiText[fmi] || 'FMI ' + fmi}) OC ${oc}`
    const severity: Severity = (fmi === 0 || fmi === 7) ? 'red' : 'yellow'
    res.push({ code: `SPN${spn} FMI${fmi}`, description: desc, severity })
  }
  return res
}

document.getElementById('parseDm1')!.addEventListener('click', () => {
  const hex = (document.getElementById('dm1') as HTMLTextAreaElement).value
  const bytes = parseHexBytes(hex)
  const items = parseDm1(bytes)
  render(items)
})

document.getElementById('decodePgn')!.addEventListener('click', () => {
  const pgn = parseInt((document.getElementById('pgn') as HTMLInputElement).value, 10)
  const data = parseHexBytes((document.getElementById('pgnData') as HTMLInputElement).value)
  const catalogOut = decodeWithCatalog(pgn, data)
  const out = catalogOut.length ? catalogOut : decodePgnFrame(pgn, data)
  const el = document.getElementById('pgnOut')!
  if (!out.length) { el.innerHTML = '<div class="ok">No definition found for this PGN</div>'; return }
  el.innerHTML = out.map(r => {
    const val = r.value == null ? 'NA' : r.value.toFixed( r.units === '°C' || r.units === '%' ? 0 : 2 )
    return `<div class="card"><div class="code">SPN ${r.spn} • ${r.name}</div><div class="desc">${val} ${r.units}</div></div>`
  }).join('')
})

// Decode from 29-bit CAN ID
function parseCanIdHex(s: string): number | null {
  const clean = s.trim().toLowerCase().replace(/^0x/, '')
  if (!/^([0-9a-f]{1,8})$/.test(clean)) return null
  return parseInt(clean, 16) >>> 0
}

function pgnFromCanId(canId: number): { pgn: number; sa: number; pf: number; ps: number; dp: number; prio: number } {
  const prio = (canId >> 26) & 0x7
  const dp = (canId >> 24) & 0x1
  const pf = (canId >> 16) & 0xFF
  const ps = (canId >> 8) & 0xFF
  const sa = canId & 0xFF
  // PDU2 (pf >= 240) includes PS in PGN; PDU1 zeroes PS in PGN
  const pgn = (dp << 16) | (pf << 8) | (pf >= 240 ? ps : 0)
  return { pgn, sa, pf, ps, dp, prio }
}

document.getElementById('decodeCan')!.addEventListener('click', () => {
  const idStr = (document.getElementById('canId') as HTMLInputElement).value
  const id = parseCanIdHex(idStr)
  const data = parseHexBytes((document.getElementById('canData') as HTMLInputElement).value)
  const metaEl = document.getElementById('canMeta')!
  if (id == null) { metaEl.innerHTML = '<div class="ok">Invalid CAN ID</div>'; return }
  const meta = pgnFromCanId(id)
  const out = decodeWithCatalog(meta.pgn, data)
  const header = `<div class=\"card\"><div class=\"code\">PGN ${meta.pgn} • SA 0x${meta.sa.toString(16).padStart(2,'0').toUpperCase()} • PF ${meta.pf} • PS ${meta.ps} • DP ${meta.dp} • Prio ${meta.prio}</div></div>`
  if (!out.length) { metaEl.innerHTML = header + '<div class="ok">No definition found for this PGN</div>'; return }
  metaEl.innerHTML = header + out.map(r => {
    const val = r.value == null ? 'NA' : r.value.toFixed( r.units === '°C' || r.units === '%' ? 0 : 2 )
    return `<div class=\"card\"><div class=\"code\">SPN ${r.spn} • ${r.name}</div><div class=\"desc\">${val} ${r.units}</div></div>`
  }).join('')
})

// Populate catalog dropdown from public/catalogs/index.json
async function hydrateCatalogs() {
  try {
    const res = await fetch('/catalogs/index.json', { cache: 'no-store' })
    if (!res.ok) return
    const data = await res.json()
    const sel = document.getElementById('catalogSelect') as HTMLSelectElement
    sel.innerHTML = '<option value="">Built-in map</option>' + (data.catalogs || []).map((c: any) => `<option value="${c.file}">${c.title}</option>`).join('')
    sel.addEventListener('change', async () => {
      const file = sel.value
      if (!file) { (document.getElementById('catStatus')!).textContent = 'Built-in map'; return }
      try {
        const json = await (await fetch(`/catalogs/${file}`, { cache: 'no-store' })).json()
        setRuntimeCatalogFromJson(json)
        ;(document.getElementById('catStatus')!).textContent = `Catalog: ${file}`
      } catch (e) {
        alert('Failed to load catalog JSON')
      }
    })
  } catch {}
}

hydrateCatalogs()

// Provide a few ready-to-use CAN examples
type Example = { label: string; idHex: string; dataHex: string }
const EXAMPLES: Example[] = [
  // EEC1 (61444) – Engine Speed ~ 800 rpm (raw = 800/0.125 = 640 -> 0x80 0x02 at bytes 4..5), speed NA
  { label: 'EEC1: Engine Speed ~800 rpm', idHex: '0x0CF00400', dataHex: 'FF FF FF FF 80 02 FF FF' },
  // ET1 (65262) – Coolant 90°C (raw=130), Oil 85°C (raw=125)
  { label: 'ET1: Coolant 90°C, Oil 85°C', idHex: '0x18FEEE00', dataHex: '82 7D FF FF FF FF FF FF' },
  // LFL1 (65263) – Fuel 50% (raw=125), Oil level 80% (raw=200)
  { label: 'LFL1: Fuel 50%, Oil 80%', idHex: '0x18FEEF00', dataHex: '7D C8 FF FF FF FF FF FF' },
  // SCR (64891) – DEF level 60% (raw=150), DEF temp 25°C (raw=65)
  { label: 'SCR: DEF 60%, Temp 25°C', idHex: '0x18FDDB00', dataHex: '96 41 FF FF FF FF FF FF' },
]

function hydrateExamples() {
  const sel = document.getElementById('exampleSelect') as HTMLSelectElement
  sel.innerHTML = EXAMPLES.map((e, i) => `<option value="${i}">${e.label}</option>`).join('')
  document.getElementById('loadExample')!.addEventListener('click', () => {
    const idx = parseInt(sel.value, 10)
    const ex = EXAMPLES[idx]
    ;(document.getElementById('canId') as HTMLInputElement).value = ex.idHex
    ;(document.getElementById('canData') as HTMLInputElement).value = ex.dataHex
  })
}

hydrateExamples()
