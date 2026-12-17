/**
 * Dump flat English catalogs (Desktop, Desktop redesign keys, web, TUI) as JSON for partial_desktop.py.
 *
 * Run from `<core>/apps/desktop` (tsconfig aliases + node_modules):
 *   ./node_modules/.bin/tsx <pack>/tools/language-packs/scripts/dump_english.mts --core <core> > english.json
 *
 * Function leaves are rendered as `{0}`/`{1}` only when they are pure templates (same rule as
 * export_desktop.mts); other functions are dropped.
 */

import { register } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const PROBES = [0, 1, 2, 5]
type Tree = Record<string, unknown>
const isTree = (v: unknown): v is Tree => typeof v === 'object' && v !== null && !Array.isArray(v)

function template(fn: (...a: unknown[]) => unknown): null | string {
  const arity = Math.max(fn.length, 1)
  try {
    const text = fn(...Array.from({ length: arity }, (_, i) => `{${i}}`))
    if (typeof text !== 'string' || text.includes('undefined') || text.includes('NaN')) return null
    for (const n of PROBES) {
      const probed = fn(...Array.from({ length: arity }, () => n))
      let expected = text
      for (let i = 0; i < arity; i++) expected = expected.split(`{${i}}`).join(String(n))
      if (probed !== expected) return null
    }
    return text
  } catch {
    return null
  }
}

function flat(tree: unknown, prefix = '', out: Record<string, string> = {}): Record<string, string> {
  if (Array.isArray(tree)) tree.forEach((v, i) => flat(v, `${prefix}${i}.`, out))
  else if (isTree(tree)) for (const [k, v] of Object.entries(tree)) flat(v, `${prefix}${k}.`, out)
  else {
    const text = typeof tree === 'string' ? tree : typeof tree === 'function' ? template(tree as never) : null
    if (text !== null) out[prefix.slice(0, -1)] = text
  }
  return out
}

const ASSET_LOADER = `export async function load(url, context, next) {
  if (/\\.(css|svg|png|jpe?g|gif|webp|woff2?|mp3|wav)(\\?.*)?$/.test(url)) {
    return { format: 'module', source: 'export default ""', shortCircuit: true }
  }
  return next(url, context)
}`
register(`data:text/javascript,${encodeURIComponent(ASSET_LOADER)}`)

const i = process.argv.indexOf('--core')
const core = resolve(i >= 0 ? process.argv[i + 1] : '.')
const load = (p: string) => import(pathToFileURL(join(core, p)).href)

const { TRANSLATIONS } = await load('apps/desktop/src/i18n/catalog.ts')
const { REDESIGN_OVERLAYS } = await load('apps/desktop/src/i18n/redesign/index.ts')
const web = await load('web/src/i18n/en.ts')
const tui = await load('ui-tui/src/i18n/en.ts')

process.stdout.write(JSON.stringify({
  desktop: flat(TRANSLATIONS.en),
  redesign: Object.keys(flat(REDESIGN_OVERLAYS.en)),
  web: flat(web.en),
  tui: flat(tui.en),
}))
