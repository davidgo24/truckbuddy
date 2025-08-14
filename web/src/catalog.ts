import * as XLSX from 'xlsx'
import { PGN_DEFS } from './j1939Map'
import type { J1939PgnDef, J1939Signal } from './j1939Map'

export type Catalog = {
  defs: J1939PgnDef[]
}

let runtimeCatalog: Catalog = { defs: PGN_DEFS }

export function getCatalog(): Catalog { return runtimeCatalog }

export function setRuntimeCatalog(defs: J1939PgnDef[]) {
  runtimeCatalog = { defs }
}

export function setRuntimeCatalogFromJson(json: any) {
  const defs = Array.isArray(json?.defs)
    ? json.defs
    : Array.isArray(json?.catalogs)
      ? json.catalogs.flatMap((c: any) => c.defs || [])
      : []
  runtimeCatalog = { defs }
}

// Expect columns (case-insensitive, trimmed):
// Category, PGN, PGN Name, SPN, SPN Name, Units, Resolution, Offset, Length, Start Byte, Data Type, Source Address
export async function importWorkbook(file: File): Promise<void> {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf)
  const allDefs: Record<number, J1939PgnDef> = {}

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    const rows: any[] = XLSX.utils.sheet_to_json(ws, { defval: '' })
    for (const row of rows) {
      const get = (k: string) => Object.entries(row).find(([key]) => key.trim().toLowerCase() === k) ?. [1] ?? ''
      const category = String(get('category')).trim() || 'Unknown'
      const pgn = Number(get('pgn'))
      const pgnName = String(get('pgn name')).trim() || `PGN ${pgn}`
      const spn = Number(get('spn'))
      const spnName = String(get('spn name')).trim() || `SPN ${spn}`
      const units = String(get('units')).trim() || ''
      const resolution = Number(String(get('resolution')).replace(/[^0-9eE+\-.]/g, '')) || 1
      const offset = Number(String(get('offset')).replace(/[^0-9eE+\-.]/g, '')) || 0
      const length = Number(get('length')) || 1
      const startByte = Number(get('start byte')) || 1
      const dataType = String(get('data type')).trim().toLowerCase() || 'unsigned'
      const sourceAddressStr = String(get('source address')).trim()
      const sourceAddress = sourceAddressStr ? parseInt(sourceAddressStr, 16) : undefined

      if (!Number.isFinite(pgn) || !Number.isFinite(spn)) continue

      const sig: J1939Signal = {
        spn,
        name: spnName,
        units,
        resolution,
        offset,
        length,
        startByte,
        type: dataType.includes('unsigned') ? 'unsigned' : 'unsigned',
      }

      if (!allDefs[pgn]) {
        allDefs[pgn] = { category, pgn, name: pgnName, sourceAddress, signals: [] }
      }
      allDefs[pgn].signals.push(sig)
    }
  }

  runtimeCatalog = { defs: Object.values(allDefs) }
}

export function decodeWithCatalog(pgn: number, dataBytes: number[]) {
  const def = runtimeCatalog.defs.find(d => d.pgn === pgn)
  if (!def) return [] as Array<{ spn: number; name: string; value: number | null; units: string }>
  // Same logic as decodePgnFrame but using runtime catalog
  const results: Array<{ spn: number; name: string; value: number | null; units: string }> = []
  for (const sig of def.signals) {
    const start = sig.startByte - 1
    const end = start + sig.length
    if (end > dataBytes.length) { results.push({ spn: sig.spn, name: sig.name, value: null, units: sig.units }); continue }

    let raw = 0
    for (let i = 0; i < sig.length; i++) raw |= (dataBytes[start + i] ?? 0) << (8 * i)

    const naMask = sig.length === 1 ? 0xFF : sig.length === 2 ? 0xFFFF : sig.length === 4 ? 0xFFFFFFFF : -1
    if ((raw >>> 0) === (naMask >>> 0)) { results.push({ spn: sig.spn, name: sig.name, value: null, units: sig.units }); continue }

    const scaled = raw * sig.resolution + sig.offset
    results.push({ spn: sig.spn, name: sig.name, value: Number.isFinite(scaled) ? scaled : null, units: sig.units })
  }
  return results
}


