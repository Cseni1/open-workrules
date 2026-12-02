import { z } from 'zod'

/**
 * The rule vocabulary: every rule type a template (or an employer's own rule set) can use.
 *
 * A rule type is jurisdiction-neutral. Templates only choose which rule types apply and with
 * which parameters. Adding a country never adds a rule type; adding a rule type is rare and
 * reviewed.
 *
 * merge: how values from several layers (e.g. US federal + California + an employer policy)
 * combine. "Stricter" always means "more protective of the worker":
 *   max     – the higher number wins (rest hours, minimum wage, multipliers)
 *   min     – the lower number wins (maximum hours, night start)
 *   and     – false wins (e.g. opt_out_allowed: any layer forbidding opt-out forbids it)
 *   or      – true wins (e.g. paid: any layer requiring paid breaks requires it)
 *   replace – the most specific layer wins (currency, time-of-day windows)
 *
 * key: rule types that can appear several times (two meal breaks, daily and weekly overtime)
 * are identified by these params; entries with the same key merge, different keys coexist.
 */

export type MergeStrategy = 'max' | 'min' | 'and' | 'or' | 'replace'

/** legal_minimum: shown in a bulk "what the template requires" card; may only be made more generous without a warning.
 *  common_default: pre-filled, one tap to change.
 *  business_choice: asked, because there is no sensible default. */
export type QuestionKind = 'legal_minimum' | 'common_default' | 'business_choice'

export interface RuleType<P extends z.ZodRawShape> {
  id: string
  title: string
  params: z.ZodObject<P>
  key: readonly (keyof P & string)[]
  merge: { [K in keyof P]: MergeStrategy }
  describe: (p: z.infer<z.ZodObject<P>>) => string
}

function rule<P extends z.ZodRawShape>(def: RuleType<P>): RuleType<P> {
  return def
}

const hours = z.number().min(0).max(24 * 14)
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time must be HH:MM')
const money = z.number().min(0)

export const ruleTypes = {
  max_shift_length: rule({
    id: 'max_shift_length',
    title: 'Maximum shift length',
    params: z.object({ hours }),
    key: [],
    merge: { hours: 'min' },
    describe: (p) => `No shift longer than ${p.hours} hours`,
  }),

  max_daily_hours: rule({
    id: 'max_daily_hours',
    title: 'Maximum hours per day',
    params: z.object({ hours }),
    key: [],
    merge: { hours: 'min' },
    describe: (p) => `No more than ${p.hours} hours of work in one day`,
  }),

  max_weekly_hours: rule({
    id: 'max_weekly_hours',
    title: 'Maximum hours per week',
    params: z.object({ hours }),
    key: [],
    merge: { hours: 'min' },
    describe: (p) => `No more than ${p.hours} hours in one week`,
  }),

  max_average_weekly_hours: rule({
    id: 'max_average_weekly_hours',
    title: 'Maximum average weekly hours',
    params: z.object({
      hours,
      reference_weeks: z.number().int().min(1).max(52),
      opt_out_allowed: z.boolean(),
    }),
    key: [],
    merge: { hours: 'min', reference_weeks: 'min', opt_out_allowed: 'and' },
    describe: (p) =>
      `Average of no more than ${p.hours} hours a week over ${p.reference_weeks} weeks` +
      (p.opt_out_allowed ? ' (staff may opt out in writing)' : ''),
  }),

  min_rest_between_shifts: rule({
    id: 'min_rest_between_shifts',
    title: 'Rest between shifts',
    params: z.object({ hours }),
    key: [],
    merge: { hours: 'max' },
    describe: (p) => `At least ${p.hours} hours off between shifts`,
  }),

  weekly_rest: rule({
    id: 'weekly_rest',
    title: 'Weekly rest',
    params: z.object({ hours, per_days: z.number().int().min(1).max(28) }),
    key: ['per_days'],
    merge: { hours: 'max', per_days: 'replace' },
    describe: (p) => `At least ${p.hours} hours of uninterrupted rest in every ${p.per_days} days`,
  }),

  break_required: rule({
    id: 'break_required',
    title: 'Break during a shift',
    params: z.object({ after_hours: hours, minutes: z.number().int().min(0).max(240), paid: z.boolean() }),
    key: ['after_hours'],
    merge: { after_hours: 'replace', minutes: 'max', paid: 'or' },
    describe: (p) =>
      `A ${p.minutes}-minute ${p.paid ? 'paid' : 'unpaid'} break when working more than ${p.after_hours} hours`,
  }),

  paid_rest_breaks: rule({
    id: 'paid_rest_breaks',
    title: 'Paid rest breaks',
    params: z.object({
      minutes: z.number().int().min(0).max(60),
      per_hours: hours,
      min_shift_hours: hours,
    }),
    key: [],
    merge: { minutes: 'max', per_hours: 'min', min_shift_hours: 'min' },
    describe: (p) =>
      `A paid ${p.minutes}-minute rest break for every ${p.per_hours} hours worked (shifts of ${p.min_shift_hours}+ hours)`,
  }),

  minor_restrictions: rule({
    id: 'minor_restrictions',
    title: 'Young worker limits',
    params: z.object({
      under_age: z.number().int().min(1).max(25),
      max_daily_hours: hours.optional(),
      max_weekly_hours: hours.optional(),
      min_daily_rest_hours: hours.optional(),
      min_weekly_rest_hours: hours.optional(),
      break_after_hours: hours.optional(),
      break_minutes: z.number().int().min(0).max(240).optional(),
      no_work_from: hhmm.optional(),
      no_work_until: hhmm.optional(),
    }),
    key: ['under_age'],
    merge: {
      under_age: 'replace',
      max_daily_hours: 'min',
      max_weekly_hours: 'min',
      min_daily_rest_hours: 'max',
      min_weekly_rest_hours: 'max',
      break_after_hours: 'min',
      break_minutes: 'max',
      no_work_from: 'replace',
      no_work_until: 'replace',
    },
    describe: (p) => {
      const parts = [
        p.max_daily_hours !== undefined && `max ${p.max_daily_hours}h a day`,
        p.max_weekly_hours !== undefined && `max ${p.max_weekly_hours}h a week`,
        p.min_daily_rest_hours !== undefined && `${p.min_daily_rest_hours}h rest between days`,
        p.break_minutes !== undefined && `${p.break_minutes}-min break after ${p.break_after_hours}h`,
        p.no_work_from && `no work ${p.no_work_from}–${p.no_work_until}`,
      ].filter(Boolean)
      return `Under ${p.under_age}s: ${parts.join(', ')}`
    },
  }),

  overtime: rule({
    id: 'overtime',
    title: 'Overtime pay',
    params: z.object({
      basis: z.enum(['daily', 'weekly', 'seventh_consecutive_day', 'contracted_hours']),
      after_hours: hours,
      multiplier: z.number().min(1).max(5),
    }),
    key: ['basis', 'after_hours'],
    merge: { basis: 'replace', after_hours: 'replace', multiplier: 'max' },
    describe: (p) => {
      const when = {
        daily: `after ${p.after_hours} hours in a day`,
        weekly: `after ${p.after_hours} hours in a week`,
        seventh_consecutive_day: `on the 7th consecutive day${p.after_hours ? ` after ${p.after_hours} hours` : ''}`,
        contracted_hours: 'above contracted hours',
      }[p.basis]
      return `${p.multiplier}× pay ${when}`
    },
  }),

  premium: rule({
    id: 'premium',
    title: 'Premium pay',
    params: z.object({
      when: z.enum(['sunday', 'saturday', 'night', 'public_holiday']),
      multiplier: z.number().min(1).max(5).optional(),
      amount_per_hour: money.optional(),
      night_from: hhmm.optional(),
      night_until: hhmm.optional(),
    }),
    key: ['when'],
    merge: {
      when: 'replace',
      multiplier: 'max',
      amount_per_hour: 'max',
      night_from: 'replace',
      night_until: 'replace',
    },
    describe: (p) =>
      `${p.when.replace('_', ' ')}: ` +
      (p.multiplier ? `${p.multiplier}× pay` : `+${p.amount_per_hour} per hour`),
  }),

  min_wage: rule({
    id: 'min_wage',
    title: 'Minimum hourly wage',
    params: z.object({
      amount: money,
      currency: z.string().length(3),
      min_age: z.number().int().min(0).max(99),
      apprentice: z.boolean().default(false),
    }),
    key: ['min_age', 'apprentice'],
    merge: { amount: 'max', currency: 'replace', min_age: 'replace', apprentice: 'replace' },
    describe: (p) =>
      `Minimum ${p.amount.toFixed(2)} ${p.currency}/hour from age ${p.min_age}${p.apprentice ? ' (apprentices)' : ''}`,
  }),

  annual_leave: rule({
    id: 'annual_leave',
    title: 'Paid annual leave',
    params: z.object({
      amount: z.number().min(0),
      unit: z.enum(['weeks', 'days']),
      cap_days: z.number().min(0).optional(),
      irregular_hours_accrual_percent: z.number().min(0).max(100).optional(),
      /** Irregular-hours workers may be paid holiday with each payslip instead of accruing leave. */
      rolled_up_holiday_pay: z.boolean().optional(),
    }),
    key: [],
    merge: { amount: 'max', unit: 'replace', cap_days: 'max', irregular_hours_accrual_percent: 'max', rolled_up_holiday_pay: 'replace' },
    describe: (p) =>
      `${p.amount} ${p.unit} paid leave a year` +
      (p.cap_days ? ` (capped at ${p.cap_days} days)` : '') +
      (p.irregular_hours_accrual_percent ? `; irregular hours accrue ${p.irregular_hours_accrual_percent}%` : ''),
  }),

  paid_sick_leave: rule({
    id: 'paid_sick_leave',
    title: 'Paid sick leave',
    params: z.object({
      accrual_hours: z.number().min(0),
      per_hours_worked: z.number().min(1),
      annual_minimum_hours: z.number().min(0).optional(),
    }),
    key: [],
    merge: { accrual_hours: 'max', per_hours_worked: 'min', annual_minimum_hours: 'max' },
    describe: (p) =>
      `${p.accrual_hours}h paid sick leave per ${p.per_hours_worked}h worked` +
      (p.annual_minimum_hours ? ` (at least ${p.annual_minimum_hours}h a year)` : ''),
  }),

  tips_policy: rule({
    id: 'tips_policy',
    title: 'Tips and service charge',
    params: z.object({
      pass_to_workers_percent: z.number().min(0).max(100),
      written_policy_required: z.boolean(),
      record_years: z.number().int().min(0).max(10),
    }),
    key: [],
    merge: { pass_to_workers_percent: 'max', written_policy_required: 'or', record_years: 'max' },
    describe: (p) =>
      `${p.pass_to_workers_percent}% of tips passed to workers` +
      (p.written_policy_required ? ', written policy required' : '') +
      (p.record_years ? `, records kept ${p.record_years} years` : ''),
  }),

  /** Employment Rights Act 2025 s.2 (ERA 1996 Part 2A): reasonable notice of shifts. The period is set by
   *  regulations not yet made (https://www.legislation.gov.uk/ukpga/2025/36/section/2); employers may set their own. */
  shift_notice: rule({
    id: 'shift_notice',
    title: 'Notice of shifts',
    params: z.object({ min_notice_hours: hours }),
    key: [],
    merge: { min_notice_hours: 'max' },
    describe: (p) => `Tell staff about a shift, or a change to it, at least ${p.min_notice_hours} hours before it starts`,
  }),

  /** Employment Rights Act 2025 s.3: payment for shifts cancelled, moved or curtailed at short notice. The window and
   *  amount are set by regulations (window capped at 7 days, amount at the pay lost), not yet made:
   *  https://www.legislation.gov.uk/ukpga/2025/36/section/3 */
  short_notice_cancellation_pay: rule({
    id: 'short_notice_cancellation_pay',
    title: 'Pay for shifts cancelled at short notice',
    params: z.object({ notice_hours: hours, pay_percent: z.number().min(0).max(100) }),
    key: [],
    merge: { notice_hours: 'max', pay_percent: 'max' },
    describe: (p) =>
      `A shift cancelled, moved or cut short less than ${p.notice_hours} hours before it starts: pay ${p.pay_percent}% of the hours lost`,
  }),

  /** Employment Rights Act 2025 s.1: offers of guaranteed hours to low- and zero-hours workers, reflecting the hours
   *  worked over a reference period. Threshold and period are set by regulations not yet made:
   *  https://www.legislation.gov.uk/ukpga/2025/36/section/1 */
  guaranteed_hours_offer: rule({
    id: 'guaranteed_hours_offer',
    title: 'Guaranteed hours offers',
    params: z.object({
      /** Contracted weekly hours at or below which the right applies (0 = zero-hours only). */
      max_contracted_weekly_hours: hours,
      reference_weeks: z.number().int().min(1).max(52),
    }),
    key: [],
    merge: { max_contracted_weekly_hours: 'max', reference_weeks: 'replace' },
    describe: (p) =>
      `Staff contracted for ${p.max_contracted_weekly_hours} hours a week or fewer: offer guaranteed hours that reflect the hours worked over the last ${p.reference_weeks} weeks`,
  }),
} as const

export type RuleTypeId = keyof typeof ruleTypes
export type RuleParams<T extends RuleTypeId> = z.infer<(typeof ruleTypes)[T]['params']>

export function isRuleTypeId(id: string): id is RuleTypeId {
  return Object.hasOwn(ruleTypes, id)
}
