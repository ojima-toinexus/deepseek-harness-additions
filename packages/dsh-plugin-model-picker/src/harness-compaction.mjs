// DSH rc.5 exposes its shared checkpoint transaction as a TypeScript source entry.
// The host build bundles these entries so Node never executes TypeScript in node_modules.
export { compactSurfaceRegion } from "@deepseek-ai/dsh-compaction-basic/src/region.ts"
export { frameSummary } from "@deepseek-ai/dsh-compaction-basic/src/summarizer.ts"
