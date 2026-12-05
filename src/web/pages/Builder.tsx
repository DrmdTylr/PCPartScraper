// The budget builder (T-176): the fastest compatible PC for a budget, from today's prices, with a reason for each part.
import { useMemo, useState, type FormEvent } from 'react'
import type { Category } from '../../shared/types.ts'
import type { PageProps } from '../App.tsx'
import { SLOTS } from '../builds.ts'
import { runBuilder, type BuilderInput, type BuildResult } from '../builder.ts'
import { formatEuro, Notice, Price, Segmented } from '../components/bits.tsx'
import { Checks } from '../components/Checks.tsx'
import { Title } from '../components/Title.tsx'
import { API, euroToCents, useAccount } from '../data/account.ts'
import { useAsync } from '../data/useAsync.ts'
import { useNow } from '../hooks.ts'
import { buildLink, partLink } from '../route.ts'
import { toRows, type Row } from '../rows.ts'

const COUNTRIES: Record<string, string> = { IE: 'Ireland', DE: 'Germany', GB: 'United Kingdom' }
const SKIPPABLE = [['ram', 'Memory'], ['storage', 'Storage'], ['cooler', 'CPU cooler'], ['case', 'Case'], ['psu', 'Power supply']] as const
const OWNABLE = [['cpu', 'CPU'], ['gpu', 'Graphics card'], ['motherboard', 'Motherboard']] as const
const START: Omit<BuilderInput, 'budget'> = {
  use: 'gaming', resolution: '1440p', cpuBrand: 'any', gpuBrand: 'any', memoryGb: null, storageTb: null,
  caseSize: 'any', cooling: 'any', countries: [], owned: {}, skip: [], keep: {},
}

export function Builder({ data, reload }: PageProps) {
  const now = useNow()
  const account = useAccount()
  const { manifest } = data
  const loaded = useAsync(async () => {
    const [bench, ...lists] = await Promise.all([data.bench(), ...SLOTS.map((s) => data.category(s.category))])
    return { bench, products: Object.fromEntries(SLOTS.map((s, i) => [s.category, lists[i]!])) as Record<Category, Awaited<ReturnType<typeof data.category>>> }
  }, [data], reload, manifest.buildId)
  const rowsBy = useMemo(() => (loaded.value
    ? Object.fromEntries(Object.entries(loaded.value.products).map(([c, p]) => [c, toRows(p, manifest, now)])) as Record<Category, Row[]>
    : null), [loaded.value, manifest, now])
  const shops = useMemo(() => new Map(manifest.shops.map((s) => [s.id, s])), [manifest])
  const countries = useMemo(() => [...new Set(manifest.shops.map((s) => s.country))], [manifest])

  const [budget, setBudget] = useState('')
  const [form, setForm] = useState(START)
  const [owned, setOwned] = useState<Partial<Record<'cpu' | 'gpu' | 'motherboard', string>>>({})
  const [asked, setAsked] = useState<BuilderInput | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [shown, setShown] = useState(0)
  const set = <K extends keyof typeof START>(k: K, v: (typeof START)[K]) => setForm({ ...form, [k]: v })
  const out = useMemo(() => (asked && rowsBy && loaded.value?.bench ? runBuilder(asked, rowsBy, loaded.value.bench, manifest, now) : null), [asked, rowsBy, loaded.value, manifest, now])
  const results = out?.best ? [out.best, ...out.alternatives] : []
  const result = results[Math.min(shown, results.length - 1)] ?? null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const cents = euroToCents(budget)
    if (cents === 'bad' || cents === null || cents <= 0) return setProblem('Enter the budget in euro, such as 1200.')
    // An owned part is named as the reader typed it; one the list does not know is left out.
    const ids = Object.fromEntries(Object.entries(owned).flatMap(([c, name]) => {
      const row = rowsBy?.[c as Category].find((r) => r.product.name === name)
      return row ? [[c, row.id]] : []
    }))
    setProblem(null)
    setShown(0)
    setAsked({ ...form, budget: cents, owned: ids, keep: {} })
  }
  const keep = (category: Category, id: string) => {
    if (!asked) return
    const pinned = { ...asked.keep }
    if (pinned[category] === id) delete pinned[category]
    else pinned[category] = id
    setShown(0)
    setAsked({ ...asked, keep: pinned })
  }

  return (
    <div className="stack">
      <Title>Builder</Title>
      <p className="muted">Puts together the fastest PC it can for your budget from today's prices, with parts that fit together, and says why it chose each one.</p>
      {loaded.error && <Notice title="The parts could not be loaded" error><p>{loaded.error}</p><button type="button" onClick={reload}>Try again</button></Notice>}
      {!loaded.value && !loaded.error && <Notice title="Loading" />}
      {loaded.value && !loaded.value.bench && <Notice title="No benchmark scores yet"><p>The builder needs them to compare parts. They arrive with the next publish of the prices.</p></Notice>}
      {loaded.value?.bench && (
        <form className="panel builder-form" onSubmit={submit} noValidate>
          <div className="builder-fields">
            <label htmlFor="budget">Budget</label>
            <input id="budget" type="text" inputMode="decimal" placeholder="€" value={budget} onChange={(e) => setBudget(e.target.value)} />
            <span>Use</span>
            <Segmented label="Use" value={form.use} onChange={(v) => set('use', v)} options={[['gaming', 'Gaming'], ['work', 'Work'], ['both', 'Both']]} />
            {form.use !== 'work' && <>
              <span>Resolution</span>
              <Segmented label="Resolution" value={form.resolution} onChange={(v) => set('resolution', v)} options={[['1080p', '1080p'], ['1440p', '1440p'], ['4k', '4K']]} />
            </>}
          </div>
          <details>
            <summary>More choices</summary>
            <div className="builder-fields">
              <label htmlFor="cpu-brand">CPU maker</label>
              <select id="cpu-brand" value={form.cpuBrand} onChange={(e) => set('cpuBrand', e.target.value as BuilderInput['cpuBrand'])}>
                <option value="any">Any</option><option>AMD</option><option>Intel</option>
              </select>
              <label htmlFor="gpu-brand">Graphics card maker</label>
              <select id="gpu-brand" value={form.gpuBrand} onChange={(e) => set('gpuBrand', e.target.value as BuilderInput['gpuBrand'])}>
                <option value="any">Any</option><option>NVIDIA</option><option>AMD</option><option>Intel</option>
              </select>
              <label htmlFor="memory">Memory</label>
              <select id="memory" value={form.memoryGb ?? ''} onChange={(e) => set('memoryGb', (Number(e.target.value) || null) as BuilderInput['memoryGb'])}>
                <option value="">By budget</option><option value="16">16 GB</option><option value="32">32 GB</option><option value="64">64 GB</option>
              </select>
              <label htmlFor="storage">Storage</label>
              <select id="storage" value={form.storageTb ?? ''} onChange={(e) => set('storageTb', (Number(e.target.value) || null) as BuilderInput['storageTb'])}>
                <option value="">By budget</option><option value="1">1 TB</option><option value="2">2 TB</option><option value="4">4 TB</option>
              </select>
              <label htmlFor="case-size">Case size</label>
              <select id="case-size" value={form.caseSize} onChange={(e) => set('caseSize', e.target.value as BuilderInput['caseSize'])}>
                <option value="any">Any</option><option value="Small">Small</option><option value="Mid">Mid tower</option><option value="Full">Full tower</option>
              </select>
              <label htmlFor="cooling">Cooling</label>
              <select id="cooling" value={form.cooling} onChange={(e) => set('cooling', e.target.value as BuilderInput['cooling'])}>
                <option value="any">Any</option><option value="Air">Air</option><option value="Liquid">Liquid</option>
              </select>
            </div>
            <fieldset>
              <legend>Shops in</legend>
              <div className="row">
                {countries.map((c) => (
                  <label className="check" key={c}>
                    <input type="checkbox" checked={form.countries.includes(c)} onChange={(e) => set('countries', e.target.checked ? [...form.countries, c] : form.countries.filter((x) => x !== c))} />
                    {COUNTRIES[c] ?? c}
                  </label>
                ))}
              </div>
              <p className="small muted">None ticked: every shop.</p>
            </fieldset>
            <fieldset>
              <legend>Already have</legend>
              <div className="row">
                {SKIPPABLE.map(([c, name]) => (
                  <label className="check" key={c}>
                    <input type="checkbox" checked={form.skip.includes(c)} onChange={(e) => set('skip', e.target.checked ? [...form.skip, c] : form.skip.filter((x) => x !== c))} />
                    {name}
                  </label>
                ))}
              </div>
              <div className="builder-fields">
                {OWNABLE.map(([c, name]) => (
                  <OwnedPicker key={c} id={`own-${c}`} label={name} rows={rowsBy?.[c] ?? []} value={owned[c] ?? ''} onChange={(v) => setOwned({ ...owned, [c]: v })} />
                ))}
              </div>
              <p className="small muted">Ticked parts are left out. A CPU, graphics card or motherboard you name counts at €0, and the rest is chosen to fit it.</p>
            </fieldset>
          </details>
          {problem && <p className="track-error" role="alert">{problem}</p>}
          <div className="row"><button className="primary" type="submit">Build</button></div>
        </form>
      )}
      {out?.problem && <Notice title="No build found"><p>{out.problem}.</p></Notice>}
      {result && asked && (
        <Result result={result} asked={asked} shops={shops} onKeep={keep} canSave={!!account?.builds} loginToSave={!account && !!API}
          save={account?.builds ? () => saveBuild(account.act, asked, result) : null} />
      )}
      {results.length > 1 && (
        <section className="stack" aria-labelledby="builder-alternatives">
          <h2 id="builder-alternatives">Alternatives</h2>
          <div className="row">
            {results.map((r, i) => (
              <button key={i} type="button" aria-pressed={i === Math.min(shown, results.length - 1)} onClick={() => setShown(i)}>
                {i === 0 ? 'Best' : `Option ${i + 1}`} · <span className="num">{formatEuro(r.total)}</span> · score <span className="num">{r.score}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function OwnedPicker({ id, label, rows, value, onChange }: { id: string; label: string; rows: Row[]; value: string; onChange: (v: string) => void }) {
  const names = useMemo(() => [...new Set(rows.map((r) => r.product.name))].sort(), [rows])
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input id={id} type="text" list={`${id}-list`} placeholder="None" value={value} onChange={(e) => onChange(e.target.value)} />
      <datalist id={`${id}-list`}>{names.map((n) => <option key={n} value={n} />)}</datalist>
    </>
  )
}

async function saveBuild(act: (path: string, method: string, body?: unknown) => Promise<unknown>, asked: BuilderInput, result: BuildResult): Promise<void> {
  const name = `Builder: ${formatEuro(asked.budget).replace(/\.00$/, '')} ${asked.use}`
  const { id } = await act('/builds', 'POST', { name }) as { id: number }
  for (const p of result.picks) {
    if (!p.owned) await act(`/builds/${id}/items`, 'POST', { category: p.category, partId: p.row.id, label: p.row.product.name, quantity: p.quantity, shop: null })
  }
  location.hash = buildLink(id)
}

function Result({ result, asked, shops, onKeep, canSave, loginToSave, save }: {
  result: BuildResult; asked: BuilderInput; shops: Map<string, { name: string }>; onKeep: (c: Category, id: string) => void
  canSave: boolean; loginToSave: boolean; save: (() => Promise<void>) | null
}) {
  const [saving, setSaving] = useState<string | null>(null)
  const order = SLOTS.map((s) => s.category)
  const picks = [...result.picks].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category))
  return (
    <>
      <section className="stack" aria-labelledby="builder-build">
        <h2 id="builder-build">Your build</h2>
        <div className="table-scroll">
          <table className="build-table builder-result">
            <caption className="sr">The parts the builder chose</caption>
            <thead><tr><th>Part</th><th>Selection</th><th className="right">Price</th><th>Where</th><th><span className="sr">Keep</span></th></tr></thead>
            <tbody>
              {picks.map((p) => (
                <tr key={p.category}>
                  <th scope="row">{SLOTS.find((s) => s.category === p.category)?.name}</th>
                  <td>
                    <a className="name" href={partLink(p.category, p.row.id)}>{p.row.product.name}</a>
                    <div className="small muted">{p.reason}</div>
                  </td>
                  <td className="right">{p.owned ? <span className="small muted">You have it</span> : <Price cents={p.each} />}</td>
                  <td>{p.shop ? shops.get(p.shop)?.name ?? p.shop : <span className="small muted">–</span>}</td>
                  <td>{!p.owned && (
                    <button type="button" className="plain" aria-pressed={asked.keep[p.category] === p.row.id} onClick={() => onKeep(p.category, p.row.id)}>
                      {asked.keep[p.category] === p.row.id ? 'Kept' : 'Keep'}<span className="sr">: {p.row.product.name}</span>
                    </button>
                  )}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td colSpan={4}>
                  <div className="build-total builder-total">
                    <strong className="price num">{formatEuro(result.total)}</strong>
                    <span className="small muted">of {formatEuro(asked.budget)}</span>
                  </div>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        {result.notes.length > 0 && <ul className="small muted builder-notes">{result.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        <div className="row">
          {canSave && save && (
            <button type="button" className="primary" disabled={saving === 'busy'} onClick={() => { setSaving('busy'); save().catch((e: Error) => setSaving(e.message)) }}>Save as build</button>
          )}
          {loginToSave && <span className="small muted">Log in to save this build.</span>}
          {saving && saving !== 'busy' && <p className="track-error" role="alert">{saving}</p>}
        </div>
      </section>
      <section className="stack" aria-labelledby="builder-checks">
        <h2 id="builder-checks">Compatibility</h2>
        <Checks checks={result.checks} shops={shops} />
      </section>
    </>
  )
}
