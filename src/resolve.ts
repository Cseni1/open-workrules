import type { RuleEntry, Template } from './template'
import { type MergeStrategy, type RuleTypeId, ruleTypes } from './vocabulary'

export interface ResolvedRule {
  rule: RuleTypeId
  params: Record<string, unknown>
  kind: RuleEntry['kind']
  /** Which layers contributed, most general first. Shown to employers as "where this came from". */
  origins: { layer: string; source?: string; note?: string }[]
}

export interface Layer {
  /** Display name, e.g. "Template: California" or "Your policy: Staff handbook p.12". */
  name: string
  rules: RuleEntry[]
}

/** Builds the layer chain for a template: root ancestor first. */
export function templateChain(id: string, all: ReadonlyMap<string, Template>): Template[] {
  const chain: Template[] = []
  const seen = new Set<string>()
  let current: string | null = id
  while (current) {
    if (seen.has(current)) throw new Error(`template cycle at "${current}"`)
    seen.add(current)
    const t = all.get(current)
    if (!t) throw new Error(`unknown template "${current}"`)
    chain.unshift(t)
    current = t.parent
  }
  return chain
}

function isActive(entry: RuleEntry, asOf: string): boolean {
  if (entry.effective_from && entry.effective_from > asOf) return false
  if (entry.effective_to && entry.effective_to < asOf) return false
  return true
}

function ruleKey(rule: RuleTypeId, params: Record<string, unknown>): string {
  const keyParts = ruleTypes[rule].key.map((k) => JSON.stringify(params[k]))
  return [rule, ...keyParts].join('|')
}

function mergeValue(strategy: MergeStrategy, a: unknown, b: unknown): unknown {
  if (a === undefined) return b
  if (b === undefined) return a
  switch (strategy) {
    case 'max':
      return Math.max(a as number, b as number)
    case 'min':
      return Math.min(a as number, b as number)
    case 'and':
      return (a as boolean) && (b as boolean)
    case 'or':
      return (a as boolean) || (b as boolean)
    case 'replace':
      return b
  }
}

/**
 * Combines layers (most general first) into one rule list, as of a date.
 * Same rule + same key → values merged with the rule type's strategy (stricter wins).
 * Pure, synchronous, no I/O: safe to run in the browser on every edit.
 */
export function resolve(layers: Layer[], asOf: string): ResolvedRule[] {
  const out = new Map<string, ResolvedRule>()
  for (const layer of layers) {
    for (const entry of layer.rules) {
      if (!isActive(entry, asOf)) continue
      const rule = entry.rule as RuleTypeId
      // Parse to apply defaults (e.g. apprentice: false) so keys compare reliably.
      const params = ruleTypes[rule].params.parse(entry.params) as Record<string, unknown>
      const key = ruleKey(rule, params)
      const origin = { layer: layer.name, source: entry.source, note: entry.note }
      const existing = out.get(key)
      if (!existing) {
        out.set(key, { rule, params, kind: entry.kind, origins: [origin] })
        continue
      }
      const merge = ruleTypes[rule].merge as Record<string, MergeStrategy>
      for (const [param, value] of Object.entries(params)) {
        existing.params[param] = mergeValue(merge[param] ?? 'replace', existing.params[param], value)
      }
      existing.origins.push(origin)
    }
  }
  return [...out.values()]
}

export function templateLayers(chain: Template[]): Layer[] {
  return chain.map((t) => ({ name: `Template: ${t.name}`, rules: t.rules }))
}
