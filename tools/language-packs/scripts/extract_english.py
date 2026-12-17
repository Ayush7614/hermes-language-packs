"""English source strings from a hermes-agent commit, flattened per surface.

core: ``locales/en.yaml`` (nested YAML, ``{name}`` placeholders).
tui:  ``ui-tui/src/i18n/en.ts`` evaluated with bun; a function leaf ``(a, b) => ...`` is rendered with
      ``{0}``, ``{1}``, which is exactly how a ``<lang>.tui.yaml`` pack writes it.
"""

from __future__ import annotations

import io
import json
import shutil
import subprocess
import tarfile
import tempfile
from pathlib import Path

import yaml

TUI_PATHS = ["ui-tui/src/i18n", "apps/shared", "apps/desktop/src/i18n",
             "apps/desktop/src/app/settings/constants.ts", "apps/desktop/src/app/settings/field-copy.ts",
             "web/src/i18n/en.ts"]

_FLATTEN_TS = """
import { en } from './ui-tui/src/i18n/en.ts'
const out: Record<string, string> = {}
const walk = (o: any, p: string) => {
  for (const [k, v] of Object.entries(o)) {
    const key = p ? `${p}.${k}` : k
    if (typeof v === 'function') out[key] = String((v as any)(...Array.from({ length: (v as any).length }, (_, i) => `{${i}}`)))
    else if (typeof v === 'string') out[key] = v
    else if (v && typeof v === 'object') walk(v, key)
  }
}
walk(en, '')
import { en as desktop } from './apps/desktop/src/i18n/en.ts'
import { enRedesign } from './apps/desktop/src/i18n/redesign/en.ts'
import { en as web } from './web/src/i18n/en.ts'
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

const eligible = flat(desktop)
for (const key of Object.keys(flat(enRedesign))) delete eligible[key]
console.log(JSON.stringify({desktop: eligible, web: flat(JSON.parse(JSON.stringify(web, (_, v) => Array.isArray(v) ? undefined : v))), tui: out}))
"""


def flatten(node, prefix: str = "") -> dict[str, str]:
    out: dict[str, str] = {}
    for key, value in (node or {}).items():
        path = f"{prefix}.{key}" if prefix else str(key)
        if isinstance(value, dict):
            out.update(flatten(value, path))
        else:
            out[path] = value
    return out


def _git(core: Path, *args: str) -> bytes:
    return subprocess.run(["git", "-C", str(core), *args], check=True, capture_output=True).stdout


def resolve(core: Path, ref: str) -> str:
    return _git(core, "rev-parse", ref).decode().strip()


def english(core: Path, sha: str) -> dict[str, dict[str, str]]:
    core_en = flatten(yaml.safe_load(_git(core, "show", f"{sha}:locales/en.yaml")))
    with tempfile.TemporaryDirectory(prefix="i18n-en-") as tmp:
        root = Path(tmp)
        archive = _git(core, "archive", sha, *TUI_PATHS)
        with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
            tar.extractall(root, filter="data")
        (root / "node_modules" / "@hermes").mkdir(parents=True)
        (root / "node_modules" / "@hermes" / "shared").symlink_to(root / "apps" / "shared")
        # Only the two field-copy tables are needed. Do not initialize the Electron UI or icons.
        settings = root / "apps/desktop/src/app/settings/constants.ts"
        source = settings.read_text()
        tables = source[source.index("export const FIELD_LABELS:"):source.index("export const SECTIONS:")]
        settings.write_text("import { defineFieldCopy } from './field-copy'\n" + tables)
        (root / "tsconfig.json").write_text(json.dumps({"compilerOptions": {"paths": {"@/*": ["./apps/desktop/src/*"]}}}))
        (root / "flatten.ts").write_text(_FLATTEN_TS)
        bun = shutil.which("bun") or "bun"
        result = subprocess.run([bun, "--no-install", "flatten.ts"], env={"PATH": str(Path(bun).parent), "HOME": tmp}, cwd=root, capture_output=True, text=True)
        if result.returncode:
            raise RuntimeError(f"TUI English extraction failed at {sha[:10]}: {result.stderr[-800:]}")
        catalogs = json.loads(result.stdout)
    if not all(catalogs[key] for key in ("tui", "desktop", "web")) or not core_en:
        raise ValueError("Empty English catalog; refusing sync")
    return {"core": core_en, **catalogs}
