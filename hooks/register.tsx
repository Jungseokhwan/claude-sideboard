import { atom, read, update } from 'claude-code'
import type { AgentInfo, EngineInterface, Register, RenderChildren } from 'claude-code'

import type { Header, Todo, TodoStatus } from '../types'

const PANE = 'status-board'
const TITLE = 'Status Board'
const TOOL = 'mcp__status-board__update_todos'
const REFRESH_MS = 3000

// Longest label 'Context' is 7 cells, longest value '100%' is 4, plus 2 of spacing each
const LABEL_CELLS = 9
const VALUE_CELLS = 6

// The mark from Claude Code's start screen, 9 cells wide
const MARK = [' ▐▛███▜▌ ', '▝▜█████▛▘', '  ▘▘ ▝▝  ']
const MARK_CELLS = 9

const COLOR = {
  main: 'claude',
  alert: '#DC5547',
}

// What the buttons offer. A pick runs the plain /model or /effort command.
type MenuKind = 'model' | 'effort'
const MENU: Record<MenuKind, readonly { value: string; label: string }[]> = {
  model: [
    { value: 'fable', label: 'Fable' },
    { value: 'opus', label: 'Opus' },
    { value: 'sonnet', label: 'Sonnet' },
    { value: 'haiku', label: 'Haiku' },
  ],
  effort: ['low', 'medium', 'high', 'xhigh', 'max'].map(value => ({ value, label: value })),
}
let openMenu: MenuKind | undefined
let pending: string | undefined
// Keeps the second press of a double click from closing the menu it just opened.
const DOUBLE_PRESS_MS = 500
let openedAt = 0

const todos = atom({ plugin: 'status-board', key: 'todos' } as const, [], {
  shape: 'todos-1',
})

const header = atom({ plugin: 'status-board', key: 'header' } as const, { effort: '', plan: '' }, {
  shape: 'header-1',
})
// Ids of finished subagents cleared from view when the person sent their next request
const clearedAgents = atom({ plugin: 'status-board', key: 'clearedAgents' } as const, [], {
  shape: 'cleared-1',
})
// State cannot be written while drawing, so values wait here until saveHeader stores them.
const seen: Partial<Header> = {}

const TODO_MARK: Record<TodoStatus, string> = {
  completed: '✓',
  in_progress: '▶',
  pending: '○',
}

const AGENT_STATUS: Record<AgentInfo['status'], string> = {
  pending: 'Pending',
  running: 'Running',
  waiting: 'Waiting',
  idle: 'Idle',
  completed: 'Done',
  failed: 'Failed',
  killed: 'Stopped',
}

const isEnded = (agent: AgentInfo) =>
  ['completed', 'failed', 'killed'].includes(agent.status)

/** Time until a reset: at most two units, minutes rounded up. */
function untilText(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const rest = minutes % 60
  const parts =
    days > 0
      ? [`${days}d`, hours > 0 && `${hours}h`]
      : [hours > 0 && `${hours}h`, rest > 0 && `${rest}m`]
  return `Resets in ${parts.filter(Boolean).join(' ')}`
}

/** Turns 'claude-opus-5-6' into 'Opus 5.6'. An unknown format is shown as received. */
function modelName(id: string): string {
  const found = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(\[1m\])?$/i.exec(id)
  if (!found) return id
  const [, family = '', major, minor, wide] = found
  const name = family.charAt(0).toUpperCase() + family.slice(1)
  return `${name} ${major}${minor ? `.${minor}` : ''}${wide ? ' (1M)' : ''}`
}

const WIDE = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const cellsOf = (text: string) =>
  [...text].reduce((sum, ch) => sum + (WIDE.test(ch) ? 2 : 1), 0)

/** Shortens paths under home to ~ (home itself stays in full) and cuts the front, so the current folder stays visible. */
function shortPath(path: string, room: number): string {
  const short = path.replace(/^([A-Za-z]:[\\/]Users|[/][a-z][/]Users|[/]Users|[/]home)[\\/][^\\/]+(?=[\\/].)/, '~')
  if (cellsOf(short) <= room) return short
  const chars = [...short]
  while (chars.length > 1 && cellsOf(chars.join('')) > room - 1) chars.shift()
  return `…${chars.join('')}`
}

/** Time since the start: at most two units. */
function elapsedText(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  if (hours > 0) return `${hours}h ${minutes % 60}m`
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`
  return `${seconds}s`
}

// Most rows Todo may take. Past that, the last row counts the rest.
const TODO_ROWS = 10
const TODO_ORDER: Record<TodoStatus, number> = { in_progress: 0, pending: 1, completed: 2 }

/** Keeps the first rows of a long list: in progress, then pending, then completed. */
function visibleTodos(list: readonly Todo[]): { shown: readonly Todo[]; hidden: number } {
  if (list.length <= TODO_ROWS) return { shown: list, hidden: 0 }
  const shown = [...list]
    .sort((a, b) => TODO_ORDER[a.status] - TODO_ORDER[b.status])
    .slice(0, TODO_ROWS - 1)
  return { shown, hidden: list.length - shown.length }
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

const toStatus = (value: unknown): TodoStatus =>
  value === 'completed' || value === 'in_progress' ? value : 'pending'

/** Turns tool input into a to-do list, or undefined when the shape is wrong. */
function toTodos(value: unknown): Todo[] | undefined {
  if (!Array.isArray(value)) return undefined
  const list: Todo[] = []
  for (const [i, item] of value.entries()) {
    const text = item?.content
    if (typeof text !== 'string') return undefined
    list.push({ id: `list-${i}`, text: oneLine(text), status: toStatus(item.status) })
  }
  return list
}

let timer: { cancel: () => void } | undefined

function stopTimer() {
  timer?.cancel()
  timer = undefined
}

const isOpen = async ($: EngineInterface) =>
  (await $.ui.panes()).some(pane => pane.id === PANE)

async function saveHeader($: EngineInterface) {
  const saved = await read($, header)
  const effort = seen.effort ?? saved.effort
  const plan = seen.plan ?? saved.plan
  if (effort !== saved.effort || plan !== saved.plan) {
    await update($, header, () => ({ effort, plan }))
  }
}

/**
 * Applies the result of /effort. Its text may hold color codes, or be missing.
 * Text that does not confirm the change is ignored; the next request corrects the value.
 */
async function applyEffort($: EngineInterface, args: string, text = '') {
  const value = args.trim().toLowerCase()
  if (!MENU.effort.some(one => one.value === value)) return
  const plain = text.replace(/\x1b\[[0-9;]*m/g, '').trim()
  if (plain !== '' && !new RegExp(`\\bset\\b.*\\b${value}\\b`, 'i').test(plain)) return
  seen.effort = value
  await saveHeader($)
  $.ui.invalidate('ui.render')
}

/** Runs the command for a pick. During a reply, it runs once that reply ends. */
async function choose($: EngineInterface, kind: MenuKind, value: string, label: string) {
  openMenu = undefined
  pending = label
  $.ui.invalidate('ui.render')
  try {
    const { text } =
      kind === 'model'
        ? await $.command.run({ command: 'model', args: value })
        : await $.command.run({ command: 'effort', args: value })
    if (kind === 'effort') await applyEffort($, value, text)
  } catch (error) {
    $.ui.toast(`Could not switch to ${label}: ${error instanceof Error ? error.message : String(error)}`)
  } finally {
    pending = undefined
    $.ui.invalidate('ui.render')
  }
}

/** Registers the tool and starts refreshing, only while the board is open. */
async function turnOn($: EngineInterface) {
  await $.tool.register({
    name: 'update_todos',
    title: 'Status Board Todo',
    description:
      "Records the main conversation's to-do list on the person's status board. Pass the whole list each time; it replaces the previous one. It only updates the display.",
    whenToUse:
      'While the status board is open: when starting multi-step work, and each time a step starts or finishes.',
    inputSchema: {
      type: 'object',
      properties: {
        todos: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              content: { type: 'string', description: "Short task title, in the person's language" },
              status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
            },
            required: ['content', 'status'],
          },
        },
      },
      required: ['todos'],
    },
  })
  await saveHeader($)
  stopTimer()
  timer = $.clock.every(REFRESH_MS, async () => {
    if (await isOpen($)) {
      await saveHeader($)
      $.ui.invalidate('ui.render')
    } else {
      stopTimer()
    }
  })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'status-board',
      description: 'Turn the status board on or off',
      immediate: true,
    })
    // Never opens by itself. It only resumes a board that is already open (a code reload).
    if (await isOpen($)) await turnOn($)

    return next(e)
  })

  on('command.run', { command: 'status-board' }, async $ => {
    if (await isOpen($)) {
      stopTimer()
      await $.ui.close({ id: PANE })
      return {
        text: 'Status board is off.',
        context: ['The status board is now closed. Stop recording to-dos on it.'],
      }
    }
    await turnOn($)
    const opened = await $.ui.open({ id: PANE, title: TITLE })
    return {
      text: opened.isPlaced
        ? 'Status board is on. Run the command again to turn it off.'
        : 'Status board is on, but there is no room to show it right now.',
      context: [
        `The person opened the status board. For multi-step work, keep its to-do list current with the ${TOOL} tool.`,
      ],
    }
  })

  // Also follows an /effort typed at the prompt. The command runs untouched.
  on('command.run', { command: 'effort' }, async ($, e, next) => {
    const ran = await next(e)
    await applyEffort($, e.args, ran.text)
    return ran
  })

  on('session.measure', ($, e, next) => {
    $.ui.invalidate('ui.render')
    return next(e)
  })

  // Reads only the effort of the main conversation's requests; everything passes through.
  on('turn.step', async function* ($, e, next) {
    if (!e.agentId) seen.effort = e.effort === undefined ? '' : String(e.effort)
    return yield* next(e)
  })

  // Reads the plan named on the start screen's logo. The logo is drawn as it is.
  on('ui.render', { component: 'Welcome' }, ($, e, next) => {
    if (e.props.plan) seen.plan = e.props.plan
    seen.effort ??= / with (\w+) effort/.exec(e.props.model)?.[1]
    return next(e)
  })

  // Redraws after each request with the limits its response carried.
  on('turn.complete', async ($, e, next) => {
    const ended = await next(e)
    await saveHeader($)
    $.ui.invalidate('ui.render')
    return ended
  })

  // Clears finished work only on a request the person sent. A subagent's completion notice
  // also starts a turn, and would clear it before it was seen. The prompt text is not read.
  on('prompt.submit', async ($, e, next) => {
    if (['composer', 'bridge', 'sdk'].includes(e.origin?.kind ?? 'composer')) {
      const list = await read($, todos)
      if (list.length > 0 && list.every(one => one.status === 'completed')) {
        await update($, todos, () => [])
      }
      const agents = await $.agent.list().catch(() => [] as AgentInfo[])
      const endedIds = agents.filter(isEnded).map(agent => agent.id)
      await update($, clearedAgents, () => endedIds)
    }
    return next(e)
  })

  // A cleared subagent that starts working again is shown again, also after it ends.
  on('turn.start', async ($, e, next) => {
    const id = e.agentId
    if (id && (await read($, clearedAgents)).includes(id)) {
      await update($, clearedAgents, ids => ids.filter(one => one !== id))
    }
    return next(e)
  })

  // /clear empties the conversation, so its to-dos go too.
  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') await update($, todos, () => [])
    return next(e)
  })

  on('tool.run', { tool: 'mcp__status-board__update_todos' }, async ($, e) => {
    if (e.agentId) return { deny: 'Only the main conversation records to-dos.' }
    const list = toTodos((e as { todos?: unknown }).todos)
    if (!list) return { deny: 'todos must be a list of { content, status }.' }
    await update($, todos, () => list)
    return { result: 'Status board updated.' }
  })

  // Where a session has Claude Code's own to-do tools, their results are followed too.
  on('tool.call', { tool: 'TodoWrite' }, async ($, e, next) => {
    const ran = await next(e)
    const list = toTodos(e.todos)
    if (!e.agentId && !ran.deny && !ran.isError && list) {
      await update($, todos, () => list)
    }
    return ran
  })

  on('tool.call', { tool: 'TaskCreate' }, async ($, e, next) => {
    const ran = await next(e)
    const task = (ran.result as { task?: { id?: string; subject?: string } } | undefined)?.task
    if (!e.agentId && !ran.deny && !ran.isError && task?.id) {
      const added: Todo = {
        id: `task-${task.id}`,
        text: oneLine(task.subject ?? e.subject),
        status: 'pending',
      }
      await update($, todos, list => [...list.filter(one => one.id !== added.id), added])
    }
    return ran
  })

  on('tool.call', { tool: 'TaskUpdate' }, async ($, e, next) => {
    const ran = await next(e)
    if (!e.agentId && !ran.deny && !ran.isError) {
      const id = `task-${e.taskId}`
      await update($, todos, list =>
        e.status === 'deleted'
          ? list.filter(one => one.id !== id)
          : list.map(one =>
              one.id === id
                ? {
                    ...one,
                    text: e.subject ? oneLine(e.subject) : one.text,
                    status: e.status ? toStatus(e.status) : one.status,
                  }
                : one,
            ),
      )
    }
    return ran
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const [usage, agents, list, now, model, cwd, version, head, cleared] = await Promise.all([
      $.session.usage().catch(() => undefined),
      $.agent.list().catch(() => [] as AgentInfo[]),
      read($, todos),
      $.clock.now(),
      $.session.model().catch(() => ''),
      $.session.cwd().catch(() => ''),
      $.session.version().catch(() => undefined),
      read($, header),
      read($, clearedAgents),
    ])

    // Past its reset time a reading is no longer known to be true, so it is left blank.
    const used = (kind: string) => {
      const window = usage?.rateLimits.find(one => one.kind === kind)
      if (!window) return undefined
      if (window.resetsAt && Date.parse(window.resetsAt) <= now) return undefined
      return Math.min(100, Math.max(0, Math.round(window.percentUsed)))
    }
    // Blank when the reset time is unknown or already past.
    const resetLine = (kind: string) => {
      const at = Date.parse(usage?.rateLimits.find(one => one.kind === kind)?.resetsAt ?? '')
      if (!(at > now)) return null
      return (
        <Box paddingLeft={LABEL_CELLS}>
          <Text dimColor wrap="truncate-end">
            {untilText(at - now)}
          </Text>
        </Box>
      )
    }
    const filled = usage?.context.percent

    const isTerminal = e.surface === 'terminal'
    const done = list.filter(one => one.status === 'completed').length
    const active = agents.filter(agent => !isEnded(agent))
    const ended = agents.filter(agent => isEnded(agent) && !cleared.includes(agent.id)).slice(-3)
    const visible = visibleTodos(list)
    const shownAgents = [...active, ...ended]
    const card = (color: string, title: string, body: RenderChildren) => (
      <Box flexDirection="column" borderStyle="round" borderColor="promptBorder" paddingX={1}>
        <Text bold color={color} wrap="truncate-end">
          {title}
        </Text>
        {body}
      </Box>
    )
    // Bar cells: the pane width less the border, padding, label and value
    const barCells = Math.max(4, e.props.bodyColumns - 4 - LABEL_CELLS - VALUE_CELLS)
    const bar = (value: number, color: string) => {
      if (!isTerminal) {
        return (
          <Box flexGrow={1} height={0.3} backgroundColor="promptBorder">
            {value > 0 && (
              <Box width={`${Math.round(value)}%`} height={0.3} backgroundColor={color} />
            )}
          </Box>
        )
      }
      // Any usage fills at least one cell; anything short of full leaves at least one.
      let cells = Math.round((value / 100) * barCells)
      if (value > 0) cells = Math.max(1, cells)
      if (value < 100) cells = Math.min(barCells - 1, cells)
      return (
        <Text>
          <Text color={color}>{'━'.repeat(cells)}</Text>
          <Text color="promptBorder">{'━'.repeat(barCells - cells)}</Text>
        </Text>
      )
    }
    const meter = (
      label: string,
      value: number | undefined,
      color: string,
    ) => (
      <Box flexDirection="row">
        <Box width={LABEL_CELLS} flexShrink={0}>
          <Text>{label}</Text>
        </Box>
        {/* With no value yet, draw the empty bar and leave the number out. */}
        {bar(value ?? 0, color)}
        {value !== undefined && (
          <Box width={VALUE_CELLS} flexShrink={0} justifyContent="flex-end">
            <Text bold color={color}>{`${value}%`}</Text>
          </Box>
        )}
      </Box>
    )

    const fiveHour = used('five_hour')
    const sevenDay = used('seven_day')

    const limitColor = (value: number | undefined) =>
      value !== undefined && value >= 80 ? COLOR.alert : COLOR.main

    const toggle = (kind: MenuKind) => async () => {
      const pressedAt = await $.clock.now()
      if (openMenu === kind) {
        if (pressedAt - openedAt < DOUBLE_PRESS_MS) return
        openMenu = undefined
      } else {
        openMenu = kind
        openedAt = pressedAt
      }
      $.ui.invalidate('ui.render')
    }
    const isCurrent = (kind: MenuKind, value: string) =>
      kind === 'model' ? model.toLowerCase().includes(value) : head.effort === value
    const menuButton = (kind: MenuKind, name: string, value: string) => (
      // One button from the name to the arrow, with a cell of margin on each side.
      <Button key={`open-${kind}`} plain onPress={toggle(kind)}>
        <Text dimColor>{` ${name} `}</Text>
        {`${value || 'Select'} ${openMenu === kind ? '▴' : '▾'} `}
      </Button>
    )
    // An option can be pressed across the full width of the box.
    const optionCells = isTerminal ? Math.max(8, e.props.bodyColumns - 4) : 0
    const menuBox = openMenu && (
      <Box flexDirection="column" borderStyle="round" borderColor={COLOR.main} paddingX={1}>
        <Text bold color={COLOR.main}>
          {openMenu === 'model' ? 'Model' : 'Effort'}
        </Text>
        {MENU[openMenu].map(one => {
          const kind = openMenu as MenuKind
          return (
            <Button
              key={`${kind}-${one.value}`}
              plain
              onPress={() => void choose($, kind, one.value, one.label)}
            >
              {`${isCurrent(kind, one.value) ? '●' : '○'} ${one.label}`.padEnd(optionCells)}
            </Button>
          )
        })}
      </Box>
    )

    return (
      <Box flexDirection="column">
        <Box flexDirection="row" gap={2} paddingX={1}>
          {isTerminal && (
            <Box flexDirection="column" width={MARK_CELLS} flexShrink={0}>
              {MARK.map(row => (
                <Text color="claude">{row}</Text>
              ))}
            </Box>
          )}
          <Box flexDirection="column">
            <Text wrap="truncate-end">
              <Text bold>Claude Code</Text>
              {version && <Text dimColor>{` v${version.base ?? version.version}`}</Text>}
            </Text>
            {head.plan !== '' && <Text wrap="truncate-end">{head.plan}</Text>}
            <Text dimColor wrap="truncate-end">
              {shortPath(cwd, Math.max(8, e.props.bodyColumns - MARK_CELLS - 4))}
            </Text>
          </Box>
        </Box>
        <Box flexDirection="row" flexWrap="wrap" columnGap={1} marginTop={1}>
          {menuButton('model', 'Model', modelName(model))}
          {menuButton('effort', 'Effort', head.effort)}
        </Box>
        {pending !== undefined && (
          <Box paddingX={1}>
            <Text dimColor wrap="truncate-end">
              {`Switching to ${pending} after the current reply`}
            </Text>
          </Box>
        )}
        {menuBox}
        {card(COLOR.main, 'Rate Limits', [
          <Box flexDirection="column">
            {meter('5-hour', fiveHour, limitColor(fiveHour))}
            {resetLine('five_hour')}
          </Box>,
          <Box flexDirection="column">
            {meter('Weekly', sevenDay, limitColor(sevenDay))}
            {resetLine('seven_day')}
          </Box>,
        ])}
        {card(
          COLOR.main,
          'Context Window',
          meter('Context', filled, (filled ?? 0) >= 80 ? COLOR.alert : COLOR.main),
        )}
        {card(
          COLOR.main,
          list.length > 0 ? `Todo  ${done}/${list.length} done` : 'Todo',
          list.length > 0 && <Box flexDirection="column">{visible.shown.map(one => (
            <Text
              wrap="truncate-end"
              dimColor={one.status === 'completed'}
              bold={one.status === 'in_progress'}
            >
              {`${TODO_MARK[one.status]} ${one.text}`}
            </Text>
          ))}
            {visible.hidden > 0 && <Text dimColor>{`+${visible.hidden} more`}</Text>}
          </Box>,
        )}
        {card(
          COLOR.main,
          'Subagents',
          shownAgents.length > 0 && <Box flexDirection="column">{shownAgents.map(agent => (
            <Box flexDirection="column">
              <Text wrap="truncate-end" dimColor={isEnded(agent)}>
                <Text bold color={agent.status === 'failed' ? COLOR.alert : COLOR.main}>
                  {AGENT_STATUS[agent.status]}
                </Text>
                {`  ${agent.type}`}
                {/* The end time is not available, so a finished agent shows no time. */}
                {!isEnded(agent) && `  ${elapsedText(now - agent.startTime)}`}
              </Text>
              <Box paddingLeft={2}>
                <Text dimColor wrap="truncate-end">
                  {oneLine(agent.label || agent.description)}
                </Text>
              </Box>
            </Box>
          ))}</Box>,
        )}
      </Box>
    )
  })
}
