export class SerialQueue {
  private readonly tails = new Map<string, Promise<unknown>>()

  get size(): number {
    return this.tails.size
  }

  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve()
    const current = previous.then(task, task)
    const settle = () => {
      if (this.tails.get(key) === tail) this.tails.delete(key)
    }
    const tail: Promise<void> = current.then(settle, settle)
    this.tails.set(key, tail)
    return current
  }
}
