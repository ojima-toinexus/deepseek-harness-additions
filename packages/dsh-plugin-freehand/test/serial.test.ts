import { describe, expect, it } from "vitest"
import { SerialQueue } from "../src/agent/serial"

describe("serial queue", () => {
  it("runs the tasks of one key one after another", async () => {
    const queue = new SerialQueue()
    const log: string[] = []
    let release = () => {}
    const first = queue.run("s1", async () => {
      log.push("first start")
      await new Promise<void>((resolve) => {
        release = resolve
      })
      log.push("first end")
      return 1
    })
    const second = queue.run("s1", async () => {
      log.push("second")
      return 2
    })
    const other = queue.run("s2", async () => {
      log.push("other")
      return 3
    })
    await other
    release()
    expect(await first).toBe(1)
    expect(await second).toBe(2)
    expect(log).toEqual(["first start", "other", "first end", "second"])
  })

  it("keeps going after a task fails", async () => {
    const queue = new SerialQueue()
    await expect(
      queue.run("s1", async () => {
        throw new Error("boom")
      }),
    ).rejects.toThrow("boom")
    expect(await queue.run("s1", async () => "next")).toBe("next")
    expect(queue.size).toBe(0)
  })
})
