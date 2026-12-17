import { createRequire } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"
import type { HarnessFacts } from "../core/types"

export const HARNESS_CONTEXT_PACKAGE = "@deepseek-ai/dsh-harness-dev-context"

export interface CreatorVariant {
  readonly checkout: string | null
  webGuiUrl(): string | null
}

export interface WebAppPort {
  getAdvertisedUrl(): string
}

export interface ProfileContextPort {
  readonly installAnchor: string
}

export type PackageEntryResolver = (specifier: string) => string

export function checkoutPath(entry: string): string {
  return fileURLToPath(new URL("../../../..", pathToFileURL(entry)))
}

export function resolvedCheckout(resolve: PackageEntryResolver): string | null {
  try {
    return checkoutPath(resolve(HARNESS_CONTEXT_PACKAGE))
  } catch {
    return null
  }
}

export function installationCheckout(profile: ProfileContextPort | undefined): string | null {
  if (profile === undefined) return null
  return resolvedCheckout((specifier) => createRequire(profile.installAnchor).resolve(specifier))
}

export function harnessFactsOf(variant: CreatorVariant): HarnessFacts {
  return { checkout: variant.checkout, webGuiUrl: variant.webGuiUrl() }
}
