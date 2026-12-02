import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { compare } from '../src/compare'
import { loadTemplates } from '../src/load'
import { resolve, templateChain, templateLayers } from '../src/resolve'

const { templates } = loadTemplates(join(import.meta.dirname, '../templates'))
const gb = resolve(templateLayers(templateChain('gb', templates)), '2026-12-01')

describe('compare employer rules with a template', () => {
  const employer = resolve(
    [
      {
        name: 'Staff handbook',
        rules: [
          { rule: 'min_rest_between_shifts', params: { hours: 12 }, kind: 'business_choice' },
          { rule: 'break_required', params: { after_hours: 6, minutes: 15, paid: true }, kind: 'business_choice' },
          { rule: 'weekly_rest', params: { hours: 24, per_days: 7 }, kind: 'business_choice' },
          { rule: 'premium', params: { when: 'sunday', multiplier: 1.5 }, kind: 'business_choice' },
        ],
      },
    ],
    '2026-12-01',
  )
  const result = compare(employer, gb)
  const verdict = (rule: string) => result.find((c) => c.rule === rule)?.verdict

  it('labels a more protective setting', () => {
    expect(verdict('min_rest_between_shifts')).toBe('more_generous')
  })

  it('labels a less protective setting and names the weaker value (warn, never block)', () => {
    const brk = result.find((c) => c.rule === 'break_required')
    expect(brk?.verdict).toBe('less_generous')
    expect(brk?.weaker).toEqual(['minutes'])
    expect(brk?.employer?.params.minutes).toBe(15) // employer value is kept as-is
  })

  it('labels identical settings, missing ones and employer extras', () => {
    expect(verdict('weekly_rest')).toBe('matches')
    expect(verdict('max_average_weekly_hours')).toBe('missing')
    expect(verdict('premium')).toBe('extra')
  })
})
