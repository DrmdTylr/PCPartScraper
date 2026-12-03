// Claude Code hooks for TICKETS.md.
//   before: (UserPromptSubmit) adds the ticket file to Claude's context and notes when the prompt began.
//   after:  (Stop) if the ticket file was not touched during this prompt, asks Claude once to update it.
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const mode = process.argv[2]
const tickets = join(process.env.CLAUDE_PROJECT_DIR ?? process.cwd(), 'TICKETS.md')
let input = {}
try { input = JSON.parse(readFileSync(0, 'utf8') || '{}') } catch {}
const marker = join(tmpdir(), `claude-tickets-${input.session_id ?? 'session'}.start`)

if (mode === 'before') {
  writeFileSync(marker, String(Date.now()))
  let text
  try { text = readFileSync(tickets, 'utf8') } catch { text = '(TICKETS.md is missing: create it.)' }
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'UserPromptSubmit',
      additionalContext: `Current TICKETS.md. Choose the ticket this prompt is about (or add one) and mark it In progress; before ending, tick off finished tickets and add new ones.\n\n${text}`,
    },
  }))
} else if (mode === 'after') {
  if (input.stop_hook_active) process.exit(0)
  let started = 0
  try { started = Number(readFileSync(marker, 'utf8')) } catch {}
  let changed = 0
  try { changed = statSync(tickets).mtimeMs } catch {}
  if (started && changed >= started) process.exit(0)
  console.log(JSON.stringify({
    decision: 'block',
    reason: 'TICKETS.md was not updated this prompt. Tick off finished tickets (move them to Done with the date), add tickets for new follow-ups, then finish. If nothing changed, say so in one line.',
  }))
}
