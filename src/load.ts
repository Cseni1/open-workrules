// Node-only helper (reads files). Not exported from index.ts so the browser bundle never includes it.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { type Template, templateSchema } from './template'

export interface LoadResult {
  templates: Map<string, Template>
  errors: { file: string; message: string }[]
}

export function loadTemplates(dir: string): LoadResult {
  const templates = new Map<string, Template>()
  const errors: LoadResult['errors'] = []
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort()) {
    const raw = parse(readFileSync(join(dir, file), 'utf8'))
    const result = templateSchema.safeParse(raw)
    if (!result.success) {
      for (const issue of result.error.issues) {
        errors.push({ file, message: `${issue.path.join('.')}: ${issue.message}` })
      }
      continue
    }
    if (`${result.data.id}.yaml` !== file) {
      errors.push({ file, message: `id "${result.data.id}" must match the file name` })
    }
    templates.set(result.data.id, result.data)
  }
  for (const t of templates.values()) {
    if (t.parent && !templates.has(t.parent)) {
      errors.push({ file: `${t.id}.yaml`, message: `parent "${t.parent}" does not exist` })
    }
  }
  return { templates, errors }
}
