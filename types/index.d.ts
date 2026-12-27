export type TodoStatus = 'pending' | 'in_progress' | 'completed'
/** An empty string where a value is not known */
export type Header = { effort: string; plan: string }
export type Todo = { id: string; text: string; status: TodoStatus }

declare module 'claude-code' {
  interface PluginState {
    'status-board': { todos: Shaped<Todo[]>; header: Shaped<Header>; clearedAgents: Shaped<string[]> }
  }
}
