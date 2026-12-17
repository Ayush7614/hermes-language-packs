/**
 * Export Desktop locale packs (`<lang>.desktop.yaml`) from hermes-agent's bundled Desktop TS catalogs.
 *
 * Run from `<core>/apps/desktop` so its tsconfig path aliases resolve:
 *
 *   cd <core>/apps/desktop && npx tsx <pack>/tools/language-packs/scripts/export_desktop.mts \
 *     --core <core> --out <pack>/locales [--langs de fr ...]
 *
 * Output is a flat `dotted.key: "text"` map of strings only (JSON-quoted scalars, valid YAML).
 * Rules:
 *  - only keys whose text differs from English are written (the rest falls back to English);
 *  - a function leaf is written as a positional `{0}`/`{1}` template only when it is a pure
 *    template: probing with numbers (0, 1, 2, 5) must give the same text as the `{i}` render.
 *    Plural/conditional functions are skipped and keep the bundled function (or English);
 *  - keys the redesigned shell's wording overlay touches (this locale's or English's) are skipped:
 *    pack strings win over both shells, so exporting them would undo the redesign wording;
 *  - a language with no bundled Desktop catalog gets an empty map (nothing to export).
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { register } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const LANGS = ['de', 'fr', 'es', 'it', 'pt', 'ru', 'uk', 'tr', 'hu', 'ga', 'af', 'ar', 'ja', 'ko', 'zh', 'zh-hant']
const PROBES = [0, 1, 2, 5]

type Tree = Record<string, unknown>
const isTree = (v: unknown): v is Tree => typeof v === 'object' && v !== null && !Array.isArray(v)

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

/** `{i}` template for a pure-template function, else null. */
function template(fn: (...a: unknown[]) => unknown): null | string {
  const arity = Math.max(fn.length, 1)
  try {
    const text = fn(...Array.from({ length: arity }, (_, i) => `{${i}}`))
    if (typeof text !== 'string' || text.includes('undefined') || text.includes('NaN')) return null
    for (const n of PROBES) {
      const probed = fn(...Array.from({ length: arity }, () => n))
      if (typeof probed !== 'string') return null
      let expected = text
      for (let i = 0; i < arity; i++) expected = expected.split(`{${i}}`).join(String(n))
      if (probed !== expected) return null
    }
    return text
  } catch {
    return null
  }
}

function leaves(tree: unknown, prefix = '', out = new Map<string, unknown>()): Map<string, unknown> {
  if (Array.isArray(tree)) {
    tree.forEach((v, i) => leaves(v, `${prefix}${i}.`, out))
  } else if (isTree(tree)) {
    for (const [k, v] of Object.entries(tree)) leaves(v, `${prefix}${k}.`, out)
  } else {
    out.set(prefix.slice(0, -1), tree)
  }
  return out
}

function asText(value: unknown): null | string {
  if (typeof value === 'string') return value
  if (typeof value === 'function') return template(value as (...a: unknown[]) => unknown)
  return null
}

// Catalog modules import components that import stylesheets/assets; load those as empty modules.
const ASSET_LOADER = `export async function load(url, context, next) {
  if (/\\.(css|svg|png|jpe?g|gif|webp|woff2?|mp3|wav)(\\?.*)?$/.test(url)) {
    return { format: 'module', source: 'export default ""', shortCircuit: true }
  }
  return next(url, context)
}`
register(`data:text/javascript,${encodeURIComponent(ASSET_LOADER)}`)

const core = resolve(arg('--core') ?? '.')
const outDir = resolve(arg('--out') ?? '.')
const langs = argList('--langs') ?? LANGS
const i18n = join(core, 'apps/desktop/src/i18n')
const load = (p: string) => import(pathToFileURL(join(i18n, p)).href)

const { TRANSLATIONS } = await load('catalog.ts')
const { REDESIGN_OVERLAYS } = await load('redesign/index.ts')
const english = leaves(TRANSLATIONS.en)
const redesignEn = new Set(leaves(REDESIGN_OVERLAYS.en).keys())

mkdirSync(outDir, { recursive: true })
const report: Record<string, Record<string, number>> = {}

for (const lang of langs) {
  const catalog = TRANSLATIONS[lang]
  const skip = new Set([...redesignEn, ...(catalog ? leaves(REDESIGN_OVERLAYS[lang]).keys() : [])])
  const lines: string[] = []
  const stats = { written: 0, sameAsEnglish: 0, dynamicSkipped: 0, redesignSkipped: 0 }

  for (const [key, value] of catalog ? leaves(catalog) : []) {
    const en = english.get(key)
    if (en === undefined) continue
    if (skip.has(key)) { stats.redesignSkipped++; continue }
    const text = asText(value)
    if (text === null) { if (value !== en) stats.dynamicSkipped++; continue }
    if (value === en || text === asText(en)) { stats.sameAsEnglish++; continue }
    lines.push(`${key}: ${JSON.stringify(text)}`)
    stats.written++
  }

  lines.sort()
  const header = catalog
    ? `# Generated by tools/language-packs/scripts/export_desktop.mts from apps/desktop/src/i18n. Do not edit by hand.\n`
    : `# Generated by tools/language-packs/scripts/export_desktop.mts: hermes-agent bundles no Desktop catalog for ${lang} yet.\n`
  writeFileSync(join(outDir, `${lang}.desktop.yaml`), header + (lines.length ? lines.join('\n') + '\n' : '{}\n'))
  report[lang] = stats
}

console.log(JSON.stringify(report, null, 1))
