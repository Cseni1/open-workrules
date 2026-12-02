import { z } from 'zod'
import { isRuleTypeId, ruleTypes } from './vocabulary'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD')

export const ruleEntrySchema = z
  .object({
    rule: z.string(),
    params: z.record(z.string(), z.unknown()),
    kind: z.enum(['legal_minimum', 'common_default', 'business_choice']).default('legal_minimum'),
    effective_from: isoDate.optional(),
    effective_to: isoDate.optional(),
    source: z.string().url().optional(),
    note: z.string().optional(),
  })
  .superRefine((entry, ctx) => {
    if (!isRuleTypeId(entry.rule)) {
      ctx.addIssue({ code: 'custom', message: `unknown rule type "${entry.rule}"`, path: ['rule'] })
      return
    }
    const parsed = ruleTypes[entry.rule].params.safeParse(entry.params)
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({ code: 'custom', message: issue.message, path: ['params', ...issue.path] })
      }
    }
  })

export const templateSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string(),
  /** Id of the template this one adds to, e.g. us-ca → us. */
  parent: z.string().nullable().default(null),
  jurisdiction: z.object({
    country: z.string().length(2).optional(),
    subdivision: z.string().optional(),
    city: z.string().optional(),
  }),
  /** draft: written from public sources, not yet checked by a reviewer. reviewed: checked on `reviewed_on`. */
  status: z.enum(['draft', 'reviewed']),
  reviewed_on: isoDate.nullable().default(null),
  reviewers: z.array(z.string()).default([]),
  currency: z.string().length(3).optional(),
  holidays: z
    .object({
      provider: z.literal('python-holidays'),
      country: z.string(),
      subdivision: z.string().optional(),
      /** The government's own list, when there is one; preferred over the provider. */
      official_source: z.string().url().optional(),
    })
    .optional(),
  /** Employee fields an employer in this place usually records. Suggestions only. */
  person_fields: z.array(z.string()).default([]),
  rules: z.array(ruleEntrySchema),
  /** Things that matter here but the vocabulary cannot express yet. Shown to employers as "not checked". */
  not_modelled: z.array(z.string()).default([]),
})

export type Template = z.infer<typeof templateSchema>
export type RuleEntry = z.infer<typeof ruleEntrySchema>
