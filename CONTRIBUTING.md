# Contributing

## Adding or fixing a place
1. Add or edit `templates/<id>.yaml`. Ids: `gb`, `us`, `us-ca`, `us-ny-nyc`. Sub-national templates set `parent`.
2. Every rule needs a `source` link to an official page and, where known, `effective_from`.
3. Write anything the vocabulary cannot express under `not_modelled` rather than approximating silently.
4. Run `pnpm test`. CI rejects unknown rule types, invalid parameters and missing sources.
5. New templates start as `status: draft`. A reviewer with local knowledge can mark one `reviewed`,
   adding their name to `reviewers` and the date to `reviewed_on`.

## Adding a rule type
Rule types live in `src/vocabulary.ts` and must be jurisdiction-neutral: describe *what* a rule
does ("rest between shifts"), never *where* it applies. Open an issue first; a new rule type
also needs check logic in the software that uses it.
