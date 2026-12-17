const ESC = "\u001b"
const BEL = "\u0007"

type ParseState = "text" | "escape" | "charset" | "csi" | "osc" | "osc-escape"

export type LineView = "text" | "raw"

interface Line {
  text: string
  raw: string
}

const RAW_ESCAPES: Readonly<Record<string, string>> = {
  "\\": "\\\\",
  "\r": "\\r",
  "\n": "\\n",
  "\t": "\\t",
  "\b": "\\b",
  [ESC]: "\\x1b",
}

export function escapeRawLine(line: string): string {
  let escaped = ""
  for (const char of line) {
    const known = RAW_ESCAPES[char]
    if (known !== undefined) {
      escaped += known
      continue
    }
    const code = char.codePointAt(0) ?? 0
    escaped += code < 0x20 || code === 0x7f ? `\\x${code.toString(16).padStart(2, "0")}` : char
  }
  return escaped
}

/**
 * Turns a remote PTY byte stream into plain lines and the raw text of each
 * line. It keeps a cursor column for carriage returns, backspaces, and the
 * common CSI cursor and erase commands. Full-screen programs are out of scope.
 */
export class TerminalBuffer {
  readonly #maxLines: number
  #lines: Line[] = []
  #text: string[] = []
  #raw = ""
  #column = 0
  #baseLine = 0
  #state: ParseState = "text"
  #parameters = ""

  constructor(maxLines = 10000) {
    this.#maxLines = maxLines
  }

  get absoluteLines(): number {
    return this.#baseLine + this.#lines.length
  }

  /** Number of completed lines; a later `since` starts after them. */
  mark(): number {
    return this.absoluteLines
  }

  write(chunk: string): void {
    for (const char of chunk) this.#feed(char)
  }

  /** The line a prompt would sit on, or the last completed line when the PTY left it empty. */
  promptLine(): string {
    if (this.#text.length > 0) return this.#currentText()
    return this.#lines.at(-1)?.text ?? ""
  }

  /** Text appended since `mark`, including the current unfinished line. */
  since(mark: number): string {
    const first = Math.max(0, mark - this.#baseLine)
    const completed = this.#lines.slice(first).map((line) => line.text)
    if (this.#text.length === 0) return completed.join("\n")
    return [...completed, this.#currentText()].join("\n")
  }

  /** Whole visible output, oldest first. */
  all(): string[] {
    return this.#all("text")
  }

  /** One page of history; `offset` is 1-based and counts from the first kept line. */
  page(
    offset: number,
    count: number,
    view: LineView = "text",
  ): { lines: string[]; offset: number; count: number; totalLines: number } {
    const all = this.#all(view)
    const total = this.#baseLine + all.length
    const start = Math.max(0, offset - 1 - this.#baseLine)
    const end = start + count
    return { lines: all.slice(start, end), offset, count, totalLines: total }
  }

  #all(view: LineView): string[] {
    const completed = this.#lines.map((line) => line[view])
    if (!this.#hasCurrent()) return completed
    return [...completed, view === "text" ? this.#currentText() : this.#raw]
  }

  #hasCurrent(): boolean {
    return this.#text.length > 0 || this.#raw.length > 0
  }

  #currentText(): string {
    return this.#text.join("")
  }

  #feed(char: string): void {
    if (this.#state === "text" && char === "\n") {
      this.#flush()
      return
    }
    this.#raw += char
    switch (this.#state) {
      case "escape":
        this.#consumeEscape(char)
        return
      case "charset":
        this.#state = "text"
        return
      case "csi":
        this.#consumeCsi(char)
        return
      case "osc":
        if (char === BEL) this.#state = "text"
        else if (char === ESC) this.#state = "osc-escape"
        return
      case "osc-escape":
        if (char === "\\") this.#state = "text"
        else if (char !== ESC) this.#state = "osc"
        return
      case "text":
        this.#consumeText(char)
    }
  }

  #consumeEscape(char: string): void {
    if (char === "[") {
      this.#parameters = ""
      this.#state = "csi"
    } else if (char === "]") this.#state = "osc"
    else if (char === "(" || char === ")") this.#state = "charset"
    else this.#state = "text"
  }

  #consumeCsi(char: string): void {
    if (char >= "\u0040" && char <= "\u007e") {
      this.#applyCsi(char)
      this.#state = "text"
      return
    }
    if (char >= "\u0020" && char <= "\u003f") this.#parameters += char
  }

  #applyCsi(final: string): void {
    const parsed = Number.parseInt(this.#parameters, 10)
    const value = Number.isNaN(parsed) ? 0 : parsed
    switch (final) {
      case "K":
        this.#eraseInLine(value)
        return
      case "C":
        this.#column += Math.max(1, value)
        return
      case "D":
        this.#column = Math.max(0, this.#column - Math.max(1, value))
        return
      case "G":
        this.#column = Math.max(0, (value === 0 ? 1 : value) - 1)
        return
      default:
    }
  }

  #eraseInLine(mode: number): void {
    if (mode === 1) {
      const end = Math.min(this.#column + 1, this.#text.length)
      for (let index = 0; index < end; index += 1) this.#text[index] = " "
      return
    }
    if (mode === 2) {
      this.#text = []
      return
    }
    this.#text.length = Math.min(this.#column, this.#text.length)
  }

  #consumeText(char: string): void {
    if (char === ESC) {
      this.#state = "escape"
      return
    }
    if (char === "\r") {
      this.#column = 0
      return
    }
    if (char === "\b") {
      this.#column = Math.max(0, this.#column - 1)
      return
    }
    if (char === "\u007f") return
    if (char < " ") return
    this.#writeAt(char)
  }

  #writeAt(char: string): void {
    if (this.#column < this.#text.length) {
      this.#text[this.#column] = char
    } else {
      while (this.#text.length < this.#column) this.#text.push(" ")
      this.#text.push(char)
    }
    this.#column += 1
  }

  #flush(): void {
    this.#lines.push({ text: this.#currentText(), raw: this.#raw })
    this.#text = []
    this.#raw = ""
    this.#column = 0
    if (this.#lines.length <= this.#maxLines) return
    const drop = this.#lines.length - this.#maxLines
    this.#lines.splice(0, drop)
    this.#baseLine += drop
  }
}

/** Compile a target prompt pattern once, with a readable failure. */
export function compilePromptPattern(pattern: string): RegExp {
  try {
    return new RegExp(pattern, "u")
  } catch (error) {
    throw new Error(
      `promptPattern is not a valid regular expression: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
}

/** Whether the visible tail ends on a line the prompt pattern matches. */
export function endsWithPrompt(line: string, pattern: RegExp): boolean {
  if (line.length === 0) return false
  const regex = new RegExp(pattern.source, pattern.flags.replaceAll("g", "").replaceAll("y", ""))
  const match = regex.exec(line)
  return match !== null && match.index + match[0].length === line.length
}
