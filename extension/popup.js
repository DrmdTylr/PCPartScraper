const $ = (id) => document.getElementById(id)
const local = chrome.storage.local
const ask = (type) => chrome.runtime.sendMessage({ type })
const time = new Intl.DateTimeFormat('en-IE', { dateStyle: 'medium', timeStyle: 'short' })

/** The site's Status page wording, where it says the same thing. */
function meaning(status) {
  if (status === 'ok') return 'Up to date'
  if (status === 'page') return 'One page opened in the browser'
  if (status.startsWith('refused')) return `The shop refused (${status.replace('refused: ', '')})`
  return status
}

async function render() {
  const { capture = false, samples = false, token = '', shops = {}, lastVisit } = await local.get(['capture', 'samples', 'token', 'shops', 'lastVisit'])
  const { visit } = await chrome.storage.session.get('visit')
  $('capture').checked = capture
  $('samples').checked = samples
  $('token').value = token

  const { plan, error } = await ask('plan')
  $('problem').hidden = !error
  $('problem').textContent = error ?? ''
  $('visit').disabled = !!error || !!visit || !plan.some((s) => s.ready)
  $('stop').hidden = !visit
  $('visiting').textContent = visit
    ? `Visiting: ${visit.current?.shop ?? ''} ${visit.current?.category ?? ''}, ${visit.pages} pages read. The tab can be left alone.`
    : lastVisit ? `Last visit ${time.format(new Date(lastVisit.at))}: ${lastVisit.why}, ${lastVisit.pages} pages.` : ''

  $('shops').replaceChildren(...plan.map((s) => {
    const li = document.createElement('li')
    const name = document.createElement('span')
    name.textContent = s.name
    const line = document.createElement('span')
    line.className = 'muted small'
    const last = shops[s.id]
    line.textContent = !s.ready ? 'No reader yet: save samples of its pages'
      : last ? `${time.format(new Date(last.at))} · ${last.listings} listings · ${meaning(last.status)}` : 'Not read yet'
    li.append(name, line)
    return li
  }))
}

$('capture').addEventListener('change', (e) => local.set({ capture: e.target.checked }))
$('samples').addEventListener('change', (e) => local.set({ samples: e.target.checked }))
$('token').addEventListener('change', async (e) => {
  await local.set({ token: e.target.value.trim() })
  render()
})
$('visit').addEventListener('click', async () => {
  $('visit').disabled = true
  const r = await ask('visit')
  if (r?.error) {
    $('problem').hidden = false
    $('problem').textContent = r.error
  }
  render()
})
$('stop').addEventListener('click', async () => {
  await ask('stop')
  render()
})
chrome.storage.onChanged.addListener(() => render())
render()
