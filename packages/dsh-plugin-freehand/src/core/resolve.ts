import type { ImageBlock } from "@deepseek-ai/dsh-llm"
import type {
  EditOperation,
  EditPlan,
  PlannedBlock,
  ResolvedBlock,
  ResolvedEdit,
  ResolvedOperation,
} from "./types"

type ImageTable = ReadonlyMap<string, ImageBlock>

export function imagePaths(plan: EditPlan): string[] {
  const paths = plan.operations.flatMap((operation) =>
    operation.content.flatMap((block) => (block.type === "image-from-path" ? [block.path] : [])),
  )
  return [...new Set(paths)]
}

export function resolvePlan(plan: EditPlan, images: ImageTable): ResolvedEdit {
  return {
    operations: plan.operations.map((operation) => resolveOperation(operation, images)),
    counts: plan.counts,
  }
}

function resolveOperation(operation: EditOperation, images: ImageTable): ResolvedOperation {
  switch (operation.kind) {
    case "replace-tool-result":
      return { ...operation, content: resolveContent(operation.content, images) }
    case "replace-user":
      return { ...operation, content: resolveContent(operation.content, images) }
    case "append-user":
      return { kind: "append-user", content: resolveContent(operation.content, images) }
  }
}

function resolveContent(content: readonly PlannedBlock[], images: ImageTable): ResolvedBlock[] {
  return content.map((block) => {
    if (block.type !== "image-from-path") return block
    const image = images.get(block.path)
    if (image === undefined) throw new Error(`freehand: the image ${block.path} was not imported`)
    return image
  })
}
