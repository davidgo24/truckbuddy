#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import * as XLSX from 'xlsx'

const repoRoot = path.resolve(path.join(import.meta.url.replace('file://', ''), '../../..'))
const dataDir = path.join(repoRoot, 'data')
const outDir = path.join(dataDir, 'historical_catalogs')

function log(...args) { console.log('[extract]', ...args) }

function normalizeRow(row) {
  const entries = Object.fromEntries(Object.entries(row).map(([k,v]) => [String(k).trim().toLowerCase(), v]))
  const get = (k) => entries[k]
  const category = String(get('category') ?? '').trim() || 'Unknown'
  const pgn = Number(get('pgn'))
  const pgnName = String(get('pgn name') ?? '').trim() || (Number.isFinite(pgn) ? `PGN ${pgn}` : 'PGN')
  const spn = Number(get('spn'))
  const spnName = String(get('spn name') ?? '').trim() || (Number.isFinite(spn) ? `SPN ${spn}` : 'SPN')
  const units = String(get('units') ?? '').trim()
  const resolution = Number(String(get('resolution') ?? '').replace(/[^0-9eE+\-.]/g, '')) || 1
  const offset = Number(String(get('offset') ?? '').replace(/[^0-9eE+\-.]/g, '')) || 0
  const length = Number(get('length')) || 1
  const startByte = Number(get('start byte')) || 1
  const dataType = String(get('data type') ?? '').trim().toLowerCase() || 'unsigned'
  const saStr = String(get('source address') ?? '').trim()
  const sourceAddress = saStr ? parseInt(saStr, 16) : undefined

  if (!Number.isFinite(pgn) || !Number.isFinite(spn)) return null
  return { category, pgn, pgnName, spn, spnName, units, resolution, offset, length, startByte, dataType, sourceAddress }
}

function convertWorkbook(filePath) {
  const wb = XLSX.read(fs.readFileSync(filePath))
  const defsByPgn = {}
  for (const sheet of wb.SheetNames) {
    const ws = wb.Sheets[sheet]
    const rows = XLSX.utils.sheet_to_json(ws, { defval: '' })
    for (const row of rows) {
      const rec = normalizeRow(row)
      if (!rec) continue
      const { category, pgn, pgnName, spn, spnName, units, resolution, offset, length, startByte, dataType, sourceAddress } = rec
      if (!defsByPgn[pgn]) defsByPgn[pgn] = { category, pgn, name: pgnName, sourceAddress, signals: [] }
      defsByPgn[pgn].signals.push({ spn, name: spnName, units, resolution, offset, length, startByte, type: 'unsigned' })
    }
  }
  return Object.values(defsByPgn)
}

async function main() {
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true })
  const files = fs.readdirSync(dataDir).filter(f => f.toLowerCase().endsWith('.xlsx'))
  if (!files.length) { log('No .xlsx files found in', dataDir); process.exit(0) }
  const merged = []
  for (const f of files) {
    const full = path.join(dataDir, f)
    log('Parsing', f)
    try {
      const defs = convertWorkbook(full)
      merged.push({ file: f, defs })
      const outPath = path.join(outDir, f.replace(/\.xlsx?$/i, '.json'))
      fs.writeFileSync(outPath, JSON.stringify({ sourceFile: f, defs }, null, 2))
      log('  -> wrote', path.relative(repoRoot, outPath))
    } catch (e) {
      console.error('  !! failed', f, e)
    }
  }
  const mergedPath = path.join(outDir, 'all_catalogs.json')
  fs.writeFileSync(mergedPath, JSON.stringify({ catalogs: merged }, null, 2))
  log('Wrote merged', path.relative(repoRoot, mergedPath))
}

main().catch(err => { console.error(err); process.exit(1) })


