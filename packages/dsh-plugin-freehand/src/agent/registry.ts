import type { ScopeKey } from "@deepseek-ai/dsh-scope"
import type { ToolDefinition, ToolRegistry } from "@deepseek-ai/dsh-tools"
import { ToolEntries } from "@deepseek-ai/dsh-tools/pipeline"
import { BASH_TOOL_NAME } from "../core/types"

export interface ToolBindings {
  bindings(scope: ScopeKey | undefined): readonly ToolDefinition[]
  binding(name: string, scope: ScopeKey | undefined): ToolDefinition | undefined
}

export class FreehandToolRegistry implements ToolRegistry, ToolBindings {
  private readonly entries: ToolEntries

  constructor(label = "a freehand tool registry") {
    this.entries = new ToolEntries(label)
  }

  register(tool: ToolDefinition): () => void {
    return this.entries.register(tool)
  }

  include(registry: Pick<ToolRegistry, "get" | "getAll">): () => void {
    return this.entries.include(registry)
  }

  get(name: string, scope?: ScopeKey): ToolDefinition | undefined {
    return name === BASH_TOOL_NAME ? this.entries.get(name, scope) : undefined
  }

  getAll(scope?: ScopeKey): readonly ToolDefinition[] {
    const bash = this.entries.get(BASH_TOOL_NAME, scope)
    return bash === undefined ? [] : [bash]
  }

  binding(name: string, scope?: ScopeKey): ToolDefinition | undefined {
    return this.entries.get(name, scope)
  }

  bindings(scope?: ScopeKey): readonly ToolDefinition[] {
    return this.entries.resolveAll(scope)
  }
}
