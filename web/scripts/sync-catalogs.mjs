#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'

const scriptDir = path.dirname(new URL(import.meta.url).pathname)
const webDir = path.resolve(path.join(scriptDir, '..'))
const repoRoot = path.resolve(path.join(webDir, '..'))
const srcDir = path.join(repoRoot, 'data', 'historical_catalogs')
const destDir = path.join(webDir, 'public', 'catalogs')

if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true })

const files = fs.existsSync(srcDir) ? fs.readdirSync(srcDir).filter(f => f.endsWith('.json')) : []
const index = []
for (const f of files) {
  const src = path.join(srcDir, f)
  const dest = path.join(destDir, f)
  fs.copyFileSync(src, dest)
  index.push({ file: f, title: f.replace(/\.json$/i, '') })
}
fs.writeFileSync(path.join(destDir, 'index.json'), JSON.stringify({ catalogs: index }, null, 2))
console.log(`[sync-catalogs] Copied ${files.length} files to public/catalogs/`)


