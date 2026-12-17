export type Release = () => void

export class AgentActivations<A extends object> {
  private readonly active = new Map<A, Release>()

  constructor(private readonly activate: (agent: A) => Release) {}

  status(agent: A, status: "idle" | "running"): void {
    if (status !== "running" || this.active.has(agent)) return
    this.active.set(agent, this.activate(agent))
  }

  disposed(agent: A): void {
    const release = this.active.get(agent)
    if (release === undefined) return
    this.active.delete(agent)
    release()
  }

  releaseAll(): void {
    const releases = [...this.active.values()]
    this.active.clear()
    for (const release of releases) release()
  }
}
