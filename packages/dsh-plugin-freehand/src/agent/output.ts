import type { CollectedOutput } from "@deepseek-ai/dsh-shell"
import { exceedsLimit, joinLongOutput } from "../core/bash-output"

export interface OutputFiles {
  write(path: string, text: string): Promise<void>
  copy(from: string, to: string): Promise<void>
  size(path: string): Promise<number>
  readRange(path: string, start: number, length: number): Promise<string>
}

export interface OutputLimits {
  readonly maxChars: number
  readonly readMaxBytes: number
}

export interface CommandOutput {
  output: string
  fullOutputPath: string | null
  notes: string[]
}

export async function readCommandOutput(
  files: OutputFiles,
  stdout: CollectedOutput,
  outputPath: string,
  limits: OutputLimits,
): Promise<CommandOutput> {
  if (!stdout.truncated) return keptOutput(files, stdout.text, outputPath, limits, [])
  const keptBytes = Buffer.byteLength(stdout.text)
  if (stdout.spillPath === undefined) {
    return keptOutput(files, stdout.text, outputPath, limits, [
      `[harness] the output was longer than the shell keeps; only its last ${keptBytes} bytes were kept, and the earlier part is lost.`,
    ])
  }
  try {
    await files.copy(stdout.spillPath, outputPath)
    const size = await files.size(outputPath)
    const half = Math.floor(limits.readMaxBytes / 2)
    const head = await files.readRange(outputPath, 0, half)
    const tail = await files.readRange(outputPath, size - half, half)
    return {
      output: joinLongOutput(head, tail, size - 2 * half, outputPath),
      fullOutputPath: outputPath,
      notes: [],
    }
  } catch (error) {
    return {
      output: stdout.text,
      fullOutputPath: null,
      notes: [
        `[harness] the full output could not be kept (${messageOf(error)}); only its last ${keptBytes} bytes are shown.`,
      ],
    }
  }
}

async function keptOutput(
  files: OutputFiles,
  text: string,
  outputPath: string,
  limits: OutputLimits,
  notes: string[],
): Promise<CommandOutput> {
  if (!exceedsLimit(text, limits.maxChars)) return { output: text, fullOutputPath: null, notes }
  try {
    await files.write(outputPath, text)
    return { output: text, fullOutputPath: outputPath, notes }
  } catch (error) {
    return {
      output: text,
      fullOutputPath: null,
      notes: [...notes, `[harness] the full output could not be saved (${messageOf(error)}).`],
    }
  }
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
