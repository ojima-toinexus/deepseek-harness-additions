import {
  type TrustedDestinationProblem,
  trustedDestinationProblem,
} from "../../shared/trusted-ranges"
import type { ConfigForm, ConfigFormSnapshot, RemoteSettingsValues } from "../types"

export const TRUSTED_DESTINATIONS_FIELD = "trustedDestinations"

export interface TrustedDestinationsSnapshot {
  readonly status: ConfigFormSnapshot<unknown>["status"]
  readonly writable: boolean
  readonly entries: readonly string[]
  readonly problem: TrustedDestinationProblem | undefined
  readonly writeError: boolean
}

export class TrustedDestinationsController {
  readonly #form: ConfigForm<RemoteSettingsValues>
  readonly #listeners = new Set<() => void>()
  readonly #unsubscribe: () => void
  #problem: TrustedDestinationProblem | undefined
  #writeError = false
  #disposed = false
  #current: TrustedDestinationsSnapshot

  constructor(form: ConfigForm<RemoteSettingsValues>) {
    this.#form = form
    this.#current = this.#project()
    this.#unsubscribe = form.subscribe(() => this.#publish())
  }

  getSnapshot(): TrustedDestinationsSnapshot {
    return this.#current
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#unsubscribe()
    this.#listeners.clear()
  }

  add(text: string): Promise<boolean> {
    const entry = text.trim()
    const entries = this.#current.entries
    const problem = trustedDestinationProblem(entry, entries)
    this.#problem = problem
    if (problem !== undefined) {
      this.#publish()
      return Promise.resolve(false)
    }
    return this.#write([...entries, entry])
  }

  remove(entry: string): Promise<boolean> {
    this.#problem = undefined
    return this.#write(this.#current.entries.filter((candidate) => candidate !== entry))
  }

  clearProblem(): void {
    if (this.#problem === undefined) return
    this.#problem = undefined
    this.#publish()
  }

  async #write(entries: readonly string[]): Promise<boolean> {
    const form = this.#form.getSnapshot()
    if (!form.writable) {
      this.#publish()
      return false
    }
    let accepted: boolean
    try {
      accepted = await this.#form.mutate(
        [{ op: "set", path: [TRUSTED_DESTINATIONS_FIELD], value: [...entries] }],
        form.revision,
      )
    } catch {
      accepted = false
    }
    this.#writeError = !accepted
    this.#publish()
    return accepted
  }

  #project(): TrustedDestinationsSnapshot {
    const form = this.#form.getSnapshot()
    return {
      status: form.status,
      writable: form.writable,
      entries: readEntries(form.value),
      problem: this.#problem,
      writeError: this.#writeError,
    }
  }

  #publish(): void {
    if (this.#disposed) return
    this.#current = this.#project()
    for (const listener of [...this.#listeners]) listener()
  }
}

function readEntries(value: RemoteSettingsValues | undefined): readonly string[] {
  const entries = value?.trustedDestinations
  if (!Array.isArray(entries)) return []
  return entries.filter((entry): entry is string => typeof entry === "string")
}
