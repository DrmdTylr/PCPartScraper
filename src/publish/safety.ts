import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

/** Anything unrecognised is an error, so a mistyped --dry-run cannot publish. */
export function deployArgs(args: string[]): { dryRun: boolean; replace: boolean } {
  const { values } = parseArgs({ args, strict: true, options: { 'dry-run': { type: 'boolean' }, 'replace-history': { type: 'boolean' } } })
  return { dryRun: values['dry-run'] ?? false, replace: values['replace-history'] ?? false }
}

/** Stops a new, nearly empty database from replacing the published history and its backup. */
export function guardShrink(rows: number, publishedRows: number | null, replace: boolean): void {
  if (publishedRows === null || replace || rows >= publishedRows * 0.9) return
  throw new Error(`The history has shrunk: ${publishedRows} prices are published, ${rows} are here. ` +
    'Restore the backup, or use --replace-history if this is intended.')
}

export function addLine(file: string, line: string): void {
  const before = existsSync(file) ? readFileSync(file, 'utf8') : ''
  appendFileSync(file, `${before && !before.endsWith('\n') ? '\n' : ''}${line}\n`)
}
