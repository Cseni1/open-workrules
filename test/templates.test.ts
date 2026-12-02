import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadTemplates } from '../src/load'
import { resolve, templateChain, templateLayers } from '../src/resolve'

const { templates, errors } = loadTemplates(join(import.meta.dirname, '../templates'))

function resolved(id: string, asOf = '2026-12-01') {
  return resolve(templateLayers(templateChain(id, templates)), asOf)
}

describe('templates', () => {
  it('all validate against the vocabulary', () => {
    expect(errors).toEqual([])
    expect(templates.size).toBeGreaterThanOrEqual(4)
  })

  it('every non-generic rule cites a source', () => {
    for (const t of templates.values()) {
      if (t.id === 'generic') continue
      for (const r of t.rules) expect(r.source, `${t.id}: ${r.rule}`).toBeTruthy()
    }
  })
})

describe('resolve', () => {
  it('California layers on top of federal, keeping both overtime bases', () => {
    const ot = resolved('us-ca').filter((r) => r.rule === 'overtime')
    const bases = ot.map((r) => `${r.params.basis}:${r.params.after_hours}`).sort()
    expect(bases).toContain('weekly:40')
    expect(bases).toContain('daily:8')
    expect(bases).toContain('daily:12')
  })

  it('the stricter minimum wage wins (California over federal)', () => {
    const wage = resolved('us-ca').find((r) => r.rule === 'min_wage' && r.params.min_age === 0)
    expect(wage?.params.amount).toBe(16.9)
    expect(wage?.origins.map((o) => o.layer)).toEqual([
      'Template: United States (federal)',
      'Template: California',
    ])
  })

  it('UK minimum wage rates are age-keyed and apprentice rate is separate', () => {
    const wages = resolved('gb').filter((r) => r.rule === 'min_wage')
    expect(wages).toHaveLength(4)
  })

  it('ignores rules not yet in force', () => {
    const before = resolve(templateLayers(templateChain('gb', templates)), '2026-03-31')
    expect(before.some((r) => r.rule === 'min_wage')).toBe(false)
  })

  it('opt-out is forbidden if any layer forbids it', () => {
    const r = resolve(
      [
        { name: 'a', rules: [{ rule: 'max_average_weekly_hours', params: { hours: 48, reference_weeks: 17, opt_out_allowed: true }, kind: 'legal_minimum' }] },
        { name: 'b', rules: [{ rule: 'max_average_weekly_hours', params: { hours: 48, reference_weeks: 17, opt_out_allowed: false }, kind: 'business_choice' }] },
      ],
      '2026-12-01',
    )
    expect(r[0]?.params.opt_out_allowed).toBe(false)
  })
})

describe('Employment Rights Act 2025 rule types', () => {
  it('exist in the vocabulary but have no GB numbers until regulations set them', () => {
    const gb = templates.get('gb')
    const era = ['shift_notice', 'short_notice_cancellation_pay', 'guaranteed_hours_offer']
    expect(gb?.rules.filter((r) => era.includes(r.rule))).toEqual([])
    expect(gb?.not_modelled.filter((n) => n.includes('Employment Rights Act 2025')).length).toBeGreaterThanOrEqual(3)
  })

  it('an employer can add them as their own rules; the stricter one wins', () => {
    const r = resolve(
      [
        { name: 'a', rules: [{ rule: 'short_notice_cancellation_pay', params: { notice_hours: 48, pay_percent: 50 }, kind: 'business_choice' }] },
        { name: 'b', rules: [{ rule: 'short_notice_cancellation_pay', params: { notice_hours: 24, pay_percent: 100 }, kind: 'business_choice' }] },
      ],
      '2026-12-01',
    )
    expect(r[0]?.params).toEqual({ notice_hours: 48, pay_percent: 100 })
  })
})
