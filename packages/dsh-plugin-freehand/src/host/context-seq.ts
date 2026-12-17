import { isSurfaceEvent, type SessionEvent } from "@deepseek-ai/dsh-session"
import type {
  ProjectionDefinition,
  SessionProjectionSummaryExcluded,
} from "@deepseek-ai/dsh-session-projection"
import { z } from "zod"
import { CONTEXT_SEQ_KEY } from "../core/context-view"

declare module "@deepseek-ai/dsh-session-projection/types" {
  interface SessionProjectionMap {
    freehandContextSeq: SessionProjectionSummaryExcluded<number>
  }
}

const NONE = -1

const PRICED_EVENTS: ReadonlySet<string> = new Set(["request/header", "image/offload"])

const seqSchema = z.number().int().min(NONE)

type ContextSeqProjection = Omit<ProjectionDefinition<typeof CONTEXT_SEQ_KEY, number>, "wire"> & {
  wire: NonNullable<ProjectionDefinition<typeof CONTEXT_SEQ_KEY, number>["wire"]>
}

export const contextSeqProjection: ContextSeqProjection = {
  key: CONTEXT_SEQ_KEY,
  stateSchema: seqSchema,
  stateVersion: 1,
  init: () => NONE,
  apply: (state, event) => (changesModelView(event) ? event.seq : state),
  wire: {
    viewSchema: seqSchema,
    view: (state) => state,
    summary: false,
  },
}

function changesModelView(event: SessionEvent): boolean {
  return isSurfaceEvent(event) || PRICED_EVENTS.has(event.type)
}
