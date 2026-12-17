import { BRIDGE_SCRIPT } from "../core/bridge-script"
import type { OwnFiles } from "./own-files"

export interface BridgeScript {
  readonly path: string
  readonly directory: string
}

export async function installBridgeScript(own: OwnFiles, root: string): Promise<BridgeScript> {
  const directory = `${root}/.bridge/bin`
  const path = `${directory}/freehand-tools`
  await own.writeExecutable(path, BRIDGE_SCRIPT)
  return { path, directory }
}
