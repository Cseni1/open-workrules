# open-workrules

An open, jurisdiction-neutral vocabulary and community templates for workplace scheduling rules:
working time, rest, breaks, young workers, overtime, premiums, minimum wage, leave and tips.

**Not legal advice.** See [DISCLAIMER.md](DISCLAIMER.md).

## Why
Every rota and HR tool re-types the same rules for every country, state and city, and gets some wrong.
open-workrules separates **what a rule is** (a small, fixed vocabulary) from **where it applies**
(plain YAML templates anyone can review), so software stays the same everywhere and only data changes.

## How it works
- **Vocabulary** (`src/vocabulary.ts`): about 15 rule types such as `min_rest_between_shifts`,
  `break_required` and `overtime`, each with typed parameters and a merge strategy.
- **Templates** (`templates/*.yaml`): which rules apply in a place, with sources and effective dates.
  Templates layer: `us-ca` adds to `us`. When layers overlap, the value more protective of the
  worker wins.
- **resolve(layers, date)**: combines layers into one rule list for a date.
- **compare(employerRules, templateRules)**: labels each employer setting as matches, more generous,
  less generous, missing or extra, so software can ask employers only about the differences.

```ts
import { resolve, templateChain, templateLayers, compare } from '@open-workrules/core'
import { loadTemplates } from '@open-workrules/core/load'

const { templates } = loadTemplates('templates')
const california = resolve(templateLayers(templateChain('us-ca', templates)), '2026-12-01')
```

## Coverage
| Template | Status |
|---|---|
| `generic`: safe defaults, not based on any law | draft |
| `gb`: United Kingdom | draft |
| `us`: United States federal | draft |
| `us-ca`: California | draft |

Contributions welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence
Code: MIT. Templates: CC BY 4.0.
