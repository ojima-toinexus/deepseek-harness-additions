import type { SurfaceNode } from "./types"

export type SurfaceSplit =
  | { ok: true; written: SurfaceNode[]; tail: SurfaceNode[] }
  | { ok: false; reason: string }

export type SurfaceCompletion =
  | { readonly kind: "complete"; readonly nodes: SurfaceNode[] }
  | { readonly kind: "running-call-gone"; readonly nodes: SurfaceNode[] }

export function completeNodes(
  nodes: readonly SurfaceNode[],
  runningCallId: string | null,
): SurfaceCompletion {
  if (runningCallId === null) return { kind: "complete", nodes: [...nodes] }
  const index = nodes.findIndex(
    (node) =>
      node.kind === "assistant" &&
      node.message.content.some(
        (block) => block.type === "tool-call" && String(block.id) === runningCallId,
      ),
  )
  if (index < 0) return { kind: "running-call-gone", nodes: [...nodes] }
  return { kind: "complete", nodes: nodes.slice(0, index) }
}

export function splitSurface(
  nodes: readonly SurfaceNode[],
  writtenSeqs: readonly number[],
): SurfaceSplit {
  const kept = writtenSeqs.every((seq, index) => nodes[index]?.seq === seq)
  if (!kept) {
    return {
      ok: false,
      reason:
        "the conversation changed since transcript.json was written (for example by /compact); edit the new file instead",
    }
  }
  return {
    ok: true,
    written: nodes.slice(0, writtenSeqs.length),
    tail: nodes.slice(writtenSeqs.length),
  }
}

export function visibleCount(nodes: readonly SurfaceNode[]): number {
  return nodes.filter((node) => node.kind !== "system").length
}
