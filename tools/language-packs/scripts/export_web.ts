/**
 * Export dashboard (web/) locale packs (`web/<lang>.json`) from hermes-agent's bundled web TS catalogs.
 *
 * Run from `<core>/web` so its tsconfig path aliases (`@hermes/shared/i18n`) resolve:
 *
 *   cd <core>/web && bun <pack>/tools/language-packs/scripts/export_web.ts \
 *     --core <core> --out <pack>/web [--langs de fr ...]
 *
 * Output is data only: a nested JSON object mirroring the English catalog's shape, holding
 * strings and string arrays. Rules:
 *  - only leaves whose text differs from English are written (the rest falls back to English);
 *  - a leaf is written only when English has the same kind there (string, or a string array of
 *    the same length); function messages are never exported and keep English at runtime;
 *  - keys are sorted so re-running on unchanged sources gives byte-identical files.
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const LANGS = ['de', 'fr', 'es', 'it', 'pt', 'ru', 'uk', 'tr', 'hu', 'ga', 'af', 'ar', 'ja', 'ko', 'zh', 'zh-hant']

type Tree = { [key: string]: Leaf }
type Leaf = string | string[] | Tree
const isTree = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string')

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}

function argList(name: string): string[] | undefined {
  const i = process.argv.indexOf(name)
  if (i < 0) return undefined
  const out: string[] = []
  for (const v of process.argv.slice(i + 1)) {
    if (v.startsWith('--')) break
    out.push(v)
  }
  return out
}

interface Stats { written: number; sameAsEnglish: number; dynamicSkipped: number; shapeSkipped: number }

/** The translated, data-only subset of *value* against English *en*, or undefined when nothing differs. */
function diff(en: unknown, value: unknown, stats: Stats): Leaf | undefined {
  if (typeof en === 'function') {
    if (value !== en) stats.dynamicSkipped++
    return undefined
  }
  if (typeof en === 'string') {
    if (typeof value !== 'string') { stats.shapeSkipped++; return undefined }
    if (value === en) { stats.sameAsEnglish++; return undefined }
    stats.written++
    return value
  }
  if (isStringArray(en)) {
    if (!isStringArray(value) || value.length !== en.length) { stats.shapeSkipped++; return undefined }
    if (value.every((s, i) => s === en[i])) { stats.sameAsEnglish++; return undefined }
    stats.written++
    return [...value]
  }
  if (isTree(en)) {
    if (!isTree(value)) { stats.shapeSkipped++; return undefined }
    const out: Tree = {}
    for (const key of Object.keys(en).sort()) {
      if (!(key in value)) continue
      const sub = diff(en[key], value[key], stats)
      if (sub !== undefined) out[key] = sub
    }
    return Object.keys(out).length ? out : undefined
  }
  stats.shapeSkipped++
  return undefined
}

const core = resolve(arg('--core') ?? '..')
const outDir = resolve(arg('--out') ?? '.')
const langs = argList('--langs') ?? LANGS
const i18n = join(core, 'web/src/i18n')
const load = (p: string) => import(pathToFileURL(join(i18n, p)).href)

const { en } = await load('en.ts')
mkdirSync(outDir, { recursive: true })
const report: Record<string, Stats> = {}

for (const lang of langs) {
  const mod = await load(`${lang}.ts`)
  const catalogs = Object.values(mod).filter(isTree)
  if (catalogs.length !== 1) throw new Error(`${lang}.ts must export exactly one catalog object`)
  const stats: Stats = { written: 0, sameAsEnglish: 0, dynamicSkipped: 0, shapeSkipped: 0 }
  const tree = diff(en, catalogs[0], stats) ?? {}
  writeFileSync(join(outDir, `${lang}.json`), JSON.stringify(tree, null, 1) + '\n')
  report[lang] = stats
}

console.log(JSON.stringify(report, null, 1))
