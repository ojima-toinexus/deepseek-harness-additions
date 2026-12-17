import { CONTEXT_SERVICE, type ContextView } from "../core/context-view"

const PACKAGE = "@loutres/dsh-plugin-freehand"

const codec = {
  mode: "strict" as const,
  typeSymbol: `${PACKAGE}/json`,
  create: () => ({ parse: (value: unknown) => value }),
}

export const CONTEXT_CONTRIBUTION = {
  package: PACKAGE,
  descriptors: [
    {
      id: `${PACKAGE}#view`,
      service: CONTEXT_SERVICE,
      namespace: CONTEXT_SERVICE,
      method: "view",
      invocation: { kind: "direct" as const },
      parameters: [{ name: "sessionId", wire: "sessionId", source: "json" as const, codec }],
      result: codec,
    },
  ],
}

export type ContextRead =
  | { readonly ok: true; readonly view: ContextView }
  | { readonly ok: false; readonly message: string }

type RemoteResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: { readonly message: string } }

interface ContextNamespace {
  view(sessionId: string): Promise<RemoteResult<ContextView>>
}

export interface RemoteMount {
  $mount(contribution: typeof CONTEXT_CONTRIBUTION): Promise<() => Promise<void>>
}

export interface ContextReader {
  read(sessionId: string): Promise<ContextRead>
  dispose(): void
}

export function createContextReader(
  remote: RemoteMount,
  get: (name: string) => unknown,
): ContextReader {
  let mounting: Promise<ContextNamespace> | undefined
  let unmount: (() => Promise<void>) | undefined
  let disposed = false

  const namespace = (): Promise<ContextNamespace> => {
    if (mounting !== undefined) return mounting
    const pending = (async () => {
      const dispose = await remote.$mount(CONTEXT_CONTRIBUTION)
      if (disposed) {
        await dispose()
        throw new Error("freehand: the context reader is closed")
      }
      unmount = dispose
      const found = get(`remote.${CONTEXT_SERVICE}`)
      if (found === undefined) throw new Error(`freehand: remote.${CONTEXT_SERVICE} is not mounted`)
      return found as ContextNamespace
    })()
    mounting = pending.catch((error: unknown) => {
      mounting = undefined
      throw error
    })
    return mounting
  }

  return {
    read: async (sessionId) => {
      try {
        const result = await (await namespace()).view(sessionId)
        return result.ok
          ? { ok: true, view: result.value }
          : { ok: false, message: result.error.message }
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) }
      }
    },
    dispose: () => {
      if (disposed) return
      disposed = true
      const pending = unmount
      unmount = undefined
      void pending?.().catch(() => undefined)
    },
  }
}
