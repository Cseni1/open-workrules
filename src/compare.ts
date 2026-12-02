import type { ResolvedRule } from './resolve'
import { type MergeStrategy, ruleTypes } from './vocabulary'

/**
 * Compares an employer's rules with a template. The employer's rules are what gets checked;
 * the template is only a reference. Nothing here blocks: it labels, so the setup screen can
 * bulk-confirm what matches and ask only about the rest.
 */
export type Verdict =
  | 'matches' // same values
  | 'more_generous' // employer is at least as protective on every value, stricter on one or more
  | 'less_generous' // employer is less protective on at least one value: warn, never block
  | 'missing' // template has it, employer does not
  | 'extra' // employer has it, template does not (normal: contract terms, premiums)

export interface Comparison {
  rule: string
  verdict: Verdict
  employer?: ResolvedRule
  template?: ResolvedRule
  /** Params where the employer is less protective, for the warning text. */
  weaker: string[]
}

function key(r: ResolvedRule): string {
  return [r.rule, ...ruleTypes[r.rule].key.map((k) => JSON.stringify(r.params[k]))].join('|')
}

/** -1 employer weaker, 0 equal, 1 employer stronger, null not comparable. */
function direction(strategy: MergeStrategy, employer: unknown, template: unknown): -1 | 0 | 1 | null {
  if (employer === template) return 0
  if (employer === undefined || template === undefined) return null
  switch (strategy) {
    case 'max':
      return (employer as number) > (template as number) ? 1 : -1
    case 'min':
      return (employer as number) < (template as number) ? 1 : -1
    case 'and':
      return employer === false ? 1 : -1
    case 'or':
      return employer === true ? 1 : -1
    case 'replace':
      return null
  }
}

export function compare(employer: ResolvedRule[], template: ResolvedRule[]): Comparison[] {
  const mine = new Map(employer.map((r) => [key(r), r]))
  const ref = new Map(template.map((r) => [key(r), r]))
  const out: Comparison[] = []

  for (const [k, t] of ref) {
    const e = mine.get(k)
    if (!e) {
      out.push({ rule: t.rule, verdict: 'missing', template: t, weaker: [] })
      continue
    }
    const merge = ruleTypes[t.rule].merge as Record<string, MergeStrategy>
    const weaker: string[] = []
    let stronger = false
    for (const param of Object.keys(merge)) {
      const d = direction(merge[param] ?? 'replace', e.params[param], t.params[param])
      if (d === -1) weaker.push(param)
      if (d === 1) stronger = true
    }
    const verdict: Verdict = weaker.length ? 'less_generous' : stronger ? 'more_generous' : 'matches'
    out.push({ rule: t.rule, verdict, employer: e, template: t, weaker })
  }
  for (const [k, e] of mine) {
    if (!ref.has(k)) out.push({ rule: e.rule, verdict: 'extra', employer: e, weaker: [] })
  }
  return out
}
