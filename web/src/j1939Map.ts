export type J1939Signal = {
  spn: number;
  name: string;
  units: string;
  resolution: number;
  offset: number;
  length: number; // bytes
  startByte: number; // 1-based
  type: 'unsigned';
};

export type J1939PgnDef = {
  category: string;
  pgn: number;
  name: string;
  sourceAddress?: number;
  signals: J1939Signal[];
};

export const PGN_DEFS: J1939PgnDef[] = [
  {
    category: 'Engine',
    pgn: 61444,
    name: 'Electronic Engine Controller 1 (EEC1)',
    sourceAddress: 0x00,
    signals: [
      { spn: 84, name: 'Wheel-Based Vehicle Speed', units: 'km/h', resolution: 0.003906, offset: 0, length: 2, startByte: 1, type: 'unsigned' },
      { spn: 190, name: 'Engine Speed', units: 'rpm', resolution: 0.125, offset: 0, length: 2, startByte: 4, type: 'unsigned' },
    ],
  },
  {
    category: 'Engine',
    pgn: 65262,
    name: 'Engine Temperature 1 (ET1)',
    sourceAddress: 0x00,
    signals: [
      { spn: 110, name: 'Engine Coolant Temperature', units: '°C', resolution: 1, offset: -40, length: 1, startByte: 1, type: 'unsigned' },
      { spn: 174, name: 'Engine Oil Temperature', units: '°C', resolution: 1, offset: -40, length: 1, startByte: 2, type: 'unsigned' },
    ],
  },
  {
    category: 'Engine',
    pgn: 65263,
    name: 'Engine Fluid Level 1 (LFL1)',
    sourceAddress: 0x00,
    signals: [
      { spn: 96, name: 'Fuel Level', units: '%', resolution: 0.4, offset: 0, length: 1, startByte: 1, type: 'unsigned' },
      { spn: 97, name: 'Engine Oil Level', units: '%', resolution: 0.4, offset: 0, length: 1, startByte: 2, type: 'unsigned' },
    ],
  },
  {
    category: 'Engine',
    pgn: 65270,
    name: 'Engine Total Hours (ETC1)',
    sourceAddress: 0x00,
    signals: [
      { spn: 247, name: 'Total Engine Hours', units: 'hours', resolution: 0.05, offset: 0, length: 4, startByte: 5, type: 'unsigned' },
    ],
  },
  {
    category: 'Engine',
    pgn: 65271,
    name: 'Engine Total Fuel Used (ETC2)',
    sourceAddress: 0x00,
    signals: [
      { spn: 250, name: 'Total Fuel Used', units: 'liters', resolution: 0.5, offset: 0, length: 4, startByte: 1, type: 'unsigned' },
    ],
  },
  {
    category: 'Emissions',
    pgn: 65110,
    name: 'Aftertreatment 1 DPF Status',
    sourceAddress: 0x00,
    signals: [
      { spn: 3701, name: 'DPF Soot Load Percent', units: '%', resolution: 0.4, offset: 0, length: 1, startByte: 1, type: 'unsigned' },
    ],
  },
  {
    category: 'Emissions',
    pgn: 64891,
    name: 'SCR Catalyst Information',
    sourceAddress: 0x00,
    signals: [
      { spn: 3697, name: 'DEF Tank Level', units: '%', resolution: 0.4, offset: 0, length: 1, startByte: 1, type: 'unsigned' },
      { spn: 3698, name: 'DEF Tank Temperature', units: '°C', resolution: 1, offset: -40, length: 1, startByte: 2, type: 'unsigned' },
    ],
  },
  {
    category: 'Fuel',
    pgn: 65257,
    name: 'Fuel Economy',
    sourceAddress: 0x00,
    signals: [
      { spn: 183, name: 'Instantaneous Fuel Economy', units: 'km/l', resolution: 0.001, offset: 0, length: 2, startByte: 1, type: 'unsigned' },
      { spn: 184, name: 'Average Fuel Economy', units: 'km/l', resolution: 0.001, offset: 0, length: 2, startByte: 3, type: 'unsigned' },
    ],
  },
  // Diagnostics DM1/DM2 are handled separately via 65226/65227 decoders
];

export function decodePgnFrame(pgn: number, dataBytes: number[]) {
  const def = PGN_DEFS.find(d => d.pgn === pgn)
  if (!def) return [] as Array<{ spn: number; name: string; value: number | null; units: string }>

  const results: Array<{ spn: number; name: string; value: number | null; units: string }> = []
  for (const sig of def.signals) {
    const start = sig.startByte - 1
    const end = start + sig.length
    if (end > dataBytes.length) { results.push({ spn: sig.spn, name: sig.name, value: null, units: sig.units }); continue }

    // Assemble little-endian unsigned
    let raw = 0
    for (let i = 0; i < sig.length; i++) raw |= (dataBytes[start + i] ?? 0) << (8 * i)

    // J1939 NA value check (all bits 1 for the field)
    const naMask = sig.length === 1 ? 0xFF : sig.length === 2 ? 0xFFFF : sig.length === 4 ? 0xFFFFFFFF : -1
    if ((raw >>> 0) === (naMask >>> 0)) { results.push({ spn: sig.spn, name: sig.name, value: null, units: sig.units }); continue }

    const scaled = raw * sig.resolution + sig.offset
    results.push({ spn: sig.spn, name: sig.name, value: Number.isFinite(scaled) ? scaled : null, units: sig.units })
  }
  return results
}


