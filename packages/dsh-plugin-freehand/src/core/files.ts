import type { SessionPaths } from "./types"

const PLAIN_NAME = /^(?!\.)[A-Za-z0-9._-]+$/

export function isSessionName(value: string): boolean {
  return PLAIN_NAME.test(value)
}

export function sessionPaths(root: string, sessionId: string): SessionPaths {
  if (!PLAIN_NAME.test(sessionId)) {
    throw new Error(`freehand: the session id "${sessionId}" cannot name a directory`)
  }
  const directory = `${root}/${sessionId}`
  return {
    directory,
    transcript: `${directory}/transcript.json`,
    state: `${root}/${sessionId}.state.json`,
    output: (callId) => `${directory}/output/${callId.replace(/[^A-Za-z0-9_-]/g, "_")}.txt`,
  }
}
