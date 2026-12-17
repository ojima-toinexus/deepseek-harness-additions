import { describe, expect, it } from "vitest"
import { watchActivity } from "../src/host/activity"
import { SubagentActivity } from "../src/host/subagents"
import { type ActivityFrame, waitsForSubagents } from "../src/shared/activity"
import type { NoticeKind } from "../src/shared/types"

const ON = { skipCompletionWhileSubagentsRun: true }
const OFF = { skipCompletionWhileSubagentsRun: false }

describe("waitsForSubagents", () => {
  it("holds a finished turn of a Session whose subagents still run", () => {
    expect(waitsForSubagents(ON, new Set(["lead"]), "lead", "completion")).toBe(true)
  })

  it("lets a finished turn through when no subagent of the Session runs", () => {
    expect(waitsForSubagents(ON, new Set(["other"]), "lead", "completion")).toBe(false)
    expect(waitsForSubagents(ON, new Set(), "lead", "completion")).toBe(false)
  })

  it("never holds approvals, questions, or plan reviews", () => {
    const kinds: NoticeKind[] = ["approval", "question", "plan-review"]
    for (const kind of kinds) {
      expect(waitsForSubagents(ON, new Set(["lead"]), "lead", kind), kind).toBe(false)
    }
  })

  it("holds nothing when the setting is off", () => {
    expect(waitsForSubagents(OFF, new Set(["lead"]), "lead", "completion")).toBe(false)
  })
})

async function next(iterator: AsyncIterator<ActivityFrame>): Promise<ActivityFrame> {
  const result = await iterator.next()
  if (result.done === true) throw new Error("the stream ended")
  return result.value
}

describe("watchActivity", () => {
  it("yields the current busy Sessions first", async () => {
    const activity = new SubagentActivity()
    activity.run("child", "lead")
    const controller = new AbortController()
    const iterator = watchActivity(activity, controller.signal)[Symbol.asyncIterator]()

    expect(await next(iterator)).toEqual({ busy: ["lead"] })

    controller.abort()
    await iterator.return?.()
  })

  it("yields each later change", async () => {
    const activity = new SubagentActivity()
    const controller = new AbortController()
    const iterator = watchActivity(activity, controller.signal)[Symbol.asyncIterator]()
    expect(await next(iterator)).toEqual({ busy: [] })

    const pending = next(iterator)
    activity.run("child", "lead")
    expect(await pending).toEqual({ busy: ["lead"] })

    activity.stop("child")
    expect(await next(iterator)).toEqual({ busy: [] })

    controller.abort()
    await iterator.return?.()
  })

  it("ends when the signal aborts while it waits", async () => {
    const activity = new SubagentActivity()
    const controller = new AbortController()
    const iterator = watchActivity(activity, controller.signal)[Symbol.asyncIterator]()
    await next(iterator)

    const pending = iterator.next()
    controller.abort()

    expect(await pending).toEqual({ done: true, value: undefined })
  })

  it("stops listening to the source when it ends", async () => {
    const activity = new SubagentActivity()
    let listeners = 0
    const source = {
      getSnapshot: () => activity.getSnapshot(),
      subscribe: (listener: () => void) => {
        listeners += 1
        const unsubscribe = activity.subscribe(listener)
        return () => {
          listeners -= 1
          unsubscribe()
        }
      },
    }
    const controller = new AbortController()
    const iterator = watchActivity(source, controller.signal)[Symbol.asyncIterator]()
    await next(iterator)
    expect(listeners).toBe(1)

    const pending = iterator.next()
    controller.abort()
    await pending

    expect(listeners).toBe(0)
  })
})
