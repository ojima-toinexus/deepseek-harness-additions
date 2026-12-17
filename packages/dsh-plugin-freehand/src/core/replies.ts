export const CUT_OFF_DETAILS = '{"reason": "max-tokens"}'

export const CUT_OFF_NOTE = `[harness] the model response was cut off: ${CUT_OFF_DETAILS}`

export const INTERRUPT_NOTE = "[harness] the user interrupted your previous turn."

export const INTERRUPTED_RESULT = "[interrupted by the user before this finished]"

export interface ReplyState {
  readonly previousTurnEndedByUser: boolean
  readonly cutOff: boolean
}

export type ReplyEvent =
  | { readonly kind: "turn-start" }
  | { readonly kind: "turn-end"; readonly abortedByUser: boolean }
  | { readonly kind: "reply"; readonly cutOff: boolean }

export function emptyReplies(): ReplyState {
  return { previousTurnEndedByUser: false, cutOff: false }
}

export function foldReplies(state: ReplyState, event: ReplyEvent): ReplyState {
  switch (event.kind) {
    case "turn-start":
      return state.cutOff ? { ...state, cutOff: false } : state
    case "turn-end":
      return event.abortedByUser === state.previousTurnEndedByUser
        ? state
        : { ...state, previousTurnEndedByUser: event.abortedByUser }
    case "reply":
      return event.cutOff === state.cutOff ? state : { ...state, cutOff: event.cutOff }
  }
}
