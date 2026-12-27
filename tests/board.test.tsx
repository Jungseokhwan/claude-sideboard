import { expect, mock, test } from 'claude-code/testing'

const pane = (surface: 'terminal' | 'desktop') => ({
  plugin: 'status-board', component: 'Pane', requestId: 'status-board', surface,
  props: { title: 'Status Board', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
}) as const

function engine(on: any, usage: any, agents: any[] = []) {
  const seen = { opens: 0, closes: 0, tools: 0, open: false, clock: undefined as any, cwd: undefined as string | undefined }
  const clock = mock.clock(on, { now: Date.parse('2026-12-27T00:00:00Z') })
  seen.clock = clock
  on('command.register', () => ({ value: { command: 'status-board' } }))
  on('tool.register', () => { seen.tools++; return { value: { tool: 'mcp__status-board__update_todos' } } })
  on('ui.panes', () => ({ value: seen.open ? [{ id: 'status-board', title: 'x', isShown: true, isFocused: false, isPlaced: true }] : [] }))
  on('ui.open', () => { seen.opens++; seen.open = true; return { value: { isPlaced: true } } })
  on('ui.close', () => { seen.closes++; seen.open = false; return { value: undefined } })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: usage }))
  on('session.model', () => ({ value: 'claude-opus-5-6' }))
  on('session.cwd', () => ({ value: seen.cwd ?? 'C:\\Users\\me\\AppData\\Local\\project\\work' }))
  on('session.version', () => ({ value: { version: '2.1.358', base: '2.1.358' } }))
  on('agent.list', () => ({ value: agents }))
  return seen
}
const START = { cwd: '/', surface: 'terminal', isInteractive: true } as const

test('session start never opens; command toggles', async ($, on) => {
  const seen = engine(on, { startedAt: 0, context: { window: 200000 }, rateLimits: [] })
  await $.session.start(START)
  expect(seen.opens).toBe(0)
  expect(seen.tools).toBe(0)
  const a = await $.command.run({ command: 'status-board' } as any)
  expect(a.text).toContain('is on')
  expect(seen.opens).toBe(1)
  expect(seen.tools).toBe(1)
  await $.command.run({ command: 'status-board' } as any)
  expect(seen.closes).toBe(1)
})

test('values drawn', async ($, on) => {
  engine(on, { startedAt: 0, context: { window: 200000, percent: 42 }, rateLimits: [
    { kind: 'five_hour', percentUsed: 30, resetsAt: '2026-12-27T03:00:00Z' },
    { kind: 'seven_day', percentUsed: 88.5, resetsAt: '2026-12-29T03:00:00Z' }] },
    [{ id: 'a', description: 'd', type: 'Explore', status: 'running', label: 'find files', startTime: Date.parse('2026-12-27T00:00:00Z') - 135_000 },
     { id: 'b', description: 'd', type: 'Plan', status: 'completed', label: 'make a plan', startTime: 0 }])
  const r = await $.tool.call({ tool: 'mcp__status-board__update_todos', todos: [{ content: 'first', status: 'completed' }, { content: 'second', status: 'in_progress' }] } as any)
  expect(r.isError).toBeFalsy()
  for (const s of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount(pane(s))
    for (const t of [/^Claude Code v2\.1\.358$/, /^….*project.work$/, /^30%$/, /^89%$/, /^Resets in 3h$/, /^Resets in 2d 3h$/, /^42%$/, /1\/2 done/, /▶ second/, /✓ first/, /^Running  Explore  2m 15s$/, /^find files$/, /^Done  Plan$/])
      expect(await ui.find({ type: 'Text', text: t })).toBeDefined()
    await ui.unmount()
  }
})

test('unknown and expired stay blank', async ($, on) => {
  engine(on, { startedAt: 0, context: { window: 200000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 30, resetsAt: '2026-12-26T03:00:00Z' }] })
  const ui = await $.ui.mount(pane('terminal'))
  expect(await ui.find({ type: 'Text', text: /%|\d\/\d|Resets in/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /^Rate Limits$/ })).toBeDefined()
  await ui.unmount()
})

test('bar fits the pane width', async ($, on) => {
  engine(on, { startedAt: 0, context: { window: 200000, percent: 4 }, rateLimits: [{ kind: 'five_hour', percentUsed: 0 }] })
  for (const cols of [20, 36, 60]) {
    const p = pane('terminal')
    const ui = await $.ui.mount({ ...p, props: { ...p.props, bodyColumns: cols } } as any)
    const bar = await ui.find({ type: 'Text', text: /^━+$/ })
    expect(bar?.text.length).toBe(Math.max(4, cols - 19))
    await ui.unmount()
  }
})

test('a finished request refreshes the limits', async ($, on) => {
  const usage = { startedAt: 0, context: { window: 200000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 30 }] }
  engine(on, usage)
  on('turn.complete', () => ({ text: 'ok' }))
  const ui = await $.ui.mount(pane('terminal'))
  expect(await ui.find({ type: 'Text', text: /^30%$/ })).toBeDefined()
  usage.rateLimits = [{ kind: 'five_hour', percentUsed: 45 }]
  expect(await ui.find({ type: 'Text', text: /^30%$/ })).toBeDefined()
  await $.turn.complete({ turnId: 't', reason: 'answer', answer: 'ok', durationMs: 1 } as any)
  expect(await ui.find({ type: 'Text', text: /^45%$/ })).toBeDefined()
  await ui.unmount()
})

test('effort and plan are blank until seen, then shown', async ($, on) => {
  engine(on, { startedAt: 0, context: { window: 200000 }, rateLimits: [] })
  on('turn.complete', () => ({ text: 'ok' }))
  on('ui.render', { component: 'Welcome' }, ($, e) => { const { Text } = $.ui.resolve(e); return <Text>logo</Text> })
  const ui = await $.ui.mount(pane('terminal'))
  expect(await ui.find({ type: 'Text', text: /Claude Pro/ })).toBeUndefined()
  const logo = await $.ui.mount({ plugin: 'status-board', component: 'Welcome', requestId: 'site:welcome', surface: 'terminal', props: { version: '2.1.358', model: 'Opus 5.6 with medium effort', plan: 'Claude Pro', cwd: '~', agent: null, isLive: true } } as any)
  expect(await logo.find({ type: 'Text', text: /logo/ })).toBeDefined()
  await $.turn.complete({ turnId: 't', reason: 'answer', answer: 'ok', durationMs: 1 } as any)
  expect((await ui.find({ key: 'open-effort' }))?.text).toContain('medium')
  expect(await ui.find({ type: 'Text', text: /^Claude Pro$/ })).toBeDefined()
  await logo.unmount()
  await ui.unmount()
})

test('turn.step passes through and records effort', async ($, on) => {
  engine(on, { startedAt: 0, context: { window: 200000 }, rateLimits: [] })
  on('turn.complete', () => ({ text: 'ok' }))
  let got: any
  on('turn.step', async function* (_: any, e: any) { got = e; return { turnId: e.turnId, index: e.index, answer: 'hi', stopReason: 'end_turn', toolUses: [], usage: null } as any })
  const run = async (extra: object) => { for await (const _ of $.turn.step({ turnId: 't', index: 0, model: 'claude-opus-5-6', messageCount: 1, ...extra } as any)) {} }
  await run({ effort: 'high' })
  expect(got.effort).toBe('high')
  await run({ effort: 'low', agentId: 'a1' })
  await $.turn.complete({ turnId: 't', reason: 'answer', answer: 'ok', durationMs: 1 } as any)
  const ui = await $.ui.mount(pane('terminal'))
  expect((await ui.find({ key: 'open-effort' }))?.text).toContain('high')
  await ui.unmount()
})

test('menus open, run the command once, and close', async ($, on) => {
  engine(on, { startedAt: 0, context: { window: 200000 }, rateLimits: [] })
  const ran: string[] = []
  on('command.run', (_: any, e: any) => { ran.push(e.command + ' ' + e.args); return { text: e.command === 'effort' ? 'Set effort level to ' + e.args : 'ok' } })
  const ui = await $.ui.mount(pane('terminal'))
  expect((await ui.find({ key: 'open-model' }))?.text).toContain('Opus 5.6')
  expect(await ui.find({ key: 'model-sonnet' })).toBeUndefined()
  await ui.press({ key: 'open-model' })
  expect((await ui.find({ key: 'model-opus' }))?.text).toContain('●')
  await ui.press({ key: 'model-sonnet' })
  expect(ran).toEqual(['model sonnet'])
  expect(await ui.find({ key: 'model-sonnet' })).toBeUndefined()
  await ui.press({ key: 'open-effort' })
  await ui.press({ key: 'effort-high' })
  expect(ran).toEqual(['model sonnet', 'effort high'])
  expect((await ui.find({ key: 'open-effort' }))?.text).toContain('high')
  expect(await ui.find({ type: 'Text', text: /Switching/ })).toBeUndefined()
  await ui.unmount()
})

test('effort follows the command, whatever its text looks like', async ($, on) => {
  engine(on, { startedAt: 0, context: { window: 200000 }, rateLimits: [] })
  let text: string | undefined
  on('command.run', () => (text === undefined ? {} : { text }))
  const ui = await $.ui.mount(pane('terminal'))
  const shown = async () => (await ui.find({ key: 'open-effort' }))?.text
  const pick = async (v: string) => { await ui.press({ key: 'open-effort' }); await ui.press({ key: 'effort-' + v }) }
  text = 'Set effort level to \x1b[1mhigh\x1b[22m (saved as your default)'
  await pick('high')
  expect(await shown()).toContain('high')
  text = undefined
  await pick('max')
  expect(await shown()).toContain('max')
  text = 'Effort is not available'
  await pick('low')
  expect(await shown()).toContain('max')
  text = 'Set effort level to medium'
  await $.command.run({ command: 'effort', args: 'medium' } as any)
  expect(await shown()).toContain('medium')
  await ui.unmount()
})

test('finished work clears only when the person sends a request', async ($, on) => {
  const agents = [
    { id: 'a', description: 'd', type: 'Explore', status: 'completed', label: 'old work', startTime: 0 },
    { id: 'b', description: 'd', type: 'Plan', status: 'running', label: 'live work', startTime: 0 },
  ]
  engine(on, { startedAt: 0, context: { window: 200000 }, rateLimits: [] }, agents)
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('prompt.submit', (_: any, e: any) => ({ text: e.text, origin: e.origin }))
  const set = (...s: string[]) => $.tool.call({ tool: 'mcp__status-board__update_todos', todos: s.map((status, i) => ({ content: 'job' + i, status })) } as any)
  const send = async (kind: string) => {
    const sent = await $.prompt.submit({ text: 'hi', wait: false, origin: { kind } } as any)
    expect((sent as any).text).toBe('hi')
  }
  const ui = await $.ui.mount(pane('terminal'))
  const has = async (text: RegExp) => (await ui.find({ type: 'Text', text })) !== undefined
  await set('completed', 'pending')
  await send('composer')
  expect(await has(/job0/)).toBe(true)
  expect(await has(/^old work$/)).toBe(false)
  expect(await has(/^live work$/)).toBe(true)

  await set('completed', 'completed')
  agents[1]!.status = 'completed'
  await send('task-notification')
  expect(await has(/job0/)).toBe(true)
  expect(await has(/^live work$/)).toBe(true)
  await send('composer')
  expect(await has(/job0/)).toBe(false)
  expect(await has(/^live work$/)).toBe(false)

  await $.turn.start({ turnId: 't', text: '', agentId: 'a' } as any)
  expect(await has(/^old work$/)).toBe(true)
  await ui.unmount()
})

test('empty bars are drawn at 0% and before any value is known', async ($, on) => {
  const usage: any = { startedAt: 0, context: { window: 200000 }, rateLimits: [] }
  engine(on, usage)
  for (const known of [false, true]) {
    if (known) { usage.context.percent = 0; usage.rateLimits = [{ kind: 'five_hour', percentUsed: 0 }, { kind: 'seven_day', percentUsed: 0 }] }
    const ui = await $.ui.mount(pane('terminal'))
    const bars = (await ui.findAll({ type: 'Text', text: /^━+$/ })).filter(one => one.text.length === 21)
    expect(bars.length >= 3).toBe(true)
    expect((await ui.find({ type: 'Text', text: /^0%$/ })) !== undefined).toBe(known)
    await ui.unmount()
  }
})

test('a double click leaves the menu open, a later press closes it', async ($, on) => {
  const { clock } = engine(on, { startedAt: 0, context: { window: 200000 }, rateLimits: [] })
  const ui = await $.ui.mount(pane('terminal'))
  await ui.press({ key: 'open-model' })
  await clock.advance(150)
  await ui.press({ key: 'open-model' })
  expect(await ui.find({ key: 'model-opus' })).toBeDefined()
  await clock.advance(1000)
  await ui.press({ key: 'open-model' })
  expect(await ui.find({ key: 'model-opus' })).toBeUndefined()
  await ui.unmount()
})

test('a long list keeps what is left first and counts the rest', async ($, on) => {
  engine(on, { startedAt: 0, context: { window: 200000 }, rateLimits: [] })
  const make = (n: number) => Array.from({ length: n }, (_, i) => ({ content: 'job' + i, status: i < n - 2 ? 'completed' : i === n - 2 ? 'in_progress' : 'pending' }))
  const set = (n: number) => $.tool.call({ tool: 'mcp__status-board__update_todos', todos: make(n) } as any)
  const ui = await $.ui.mount(pane('terminal'))
  const rows = async () => (await ui.findAll({ type: 'Text', text: /^([✓▶○] job|\+)/ })).map(one => one.text)
  await set(10)
  expect((await rows()).length).toBe(10)
  await set(15)
  const long = await rows()
  expect(long.length).toBe(10)
  expect(long.slice(0, 2)).toEqual(['▶ job13', '○ job14'])
  expect(long.at(-1)).toBe('+6 more')
  expect(await ui.find({ type: 'Text', text: /13\/15 done/ })).toBeDefined()
  await ui.unmount()
})

const FULL = { startedAt: 0, context: { window: 200000, percent: 16 }, rateLimits: [
  { kind: 'five_hour', percentUsed: 4, resetsAt: '2026-12-27T03:00:00Z' },
  { kind: 'seven_day', percentUsed: 85, resetsAt: '2026-12-29T03:00:00Z' }] }
const ONE_AGENT = [{ id: 'a', description: 'd', type: 'general-purpose', status: 'running', label: 'find files', startTime: 0 }]

test('everything draws and the menus work on every surface', async ($, on) => {
  engine(on, FULL, ONE_AGENT)
  const ran: string[] = []
  on('command.run', (_: any, e: any) => { ran.push(e.command + ' ' + e.args); return { text: 'Set effort level to ' + e.args } })
  await $.tool.call({ tool: 'mcp__status-board__update_todos', todos: [{ content: 'first', status: 'in_progress' }] } as any)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...pane('terminal'), surface } as any)
    for (const text of [/^4%$/, /^85%$/, /^16%$/, /^Resets in 3h$/, /^Rate Limits$/, /^Context Window$/, /^Todo  0\/1 done$/, /^▶ first$/, /^Subagents$/, /^find files$/, /^Claude Code/])
      expect([surface, String(text), (await ui.find({ type: 'Text', text })) !== undefined]).toEqual([surface, String(text), true])
    await ui.press({ key: 'open-effort' })
    await ui.press({ key: 'effort-low' })
    expect(ran.at(-1)).toBe('effort low')
    await ui.unmount()
  }
  expect(ran.length).toBe(4)
})

test('fits narrow and wide panes, docked or inline', async ($, on) => {
  engine(on, FULL, ONE_AGENT)
  for (const placement of ['dock', 'inline'] as const)
    for (const bodyColumns of [24, 40, 80, 200]) {
      const p = pane('terminal')
      const ui = await $.ui.mount({ ...p, props: { ...p.props, placement, bodyColumns } } as any)
      const bar = await ui.find({ type: 'Text', text: /^━+$/ })
      expect((bar?.text.length ?? 0) + 9 + 6 + 4 <= bodyColumns).toBe(true)
      await ui.unmount()
    }
})

test('paths under home are shortened, home itself is shown in full', async ($, on) => {
  const seen = engine(on, FULL)
  for (const [cwd, shown] of [
    ['C:\\Users\\me', 'C:\\Users\\me'], ['C:\\Users\\me\\dev', '~\\dev'], ['/Users/me/dev', '~/dev'],
    ['/home/me/dev', '~/dev'], ['/c/Users/me/dev', '~/dev'], ['/mnt/c/Users/me/dev', '/mnt/c/Users/me/dev'], ['/srv/app', '/srv/app'], ['/home/me', '/home/me'],
  ] as const) {
    seen.cwd = cwd
    const ui = await $.ui.mount(pane('terminal'))
    const hit = (await ui.findAll({ type: 'Text' })).some(one => one.text === shown)
    expect([cwd, hit]).toEqual([cwd, true])
    await ui.unmount()
  }
})
