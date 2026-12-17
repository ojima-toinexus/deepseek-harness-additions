import { isAbsolute, join } from "node:path"
import { describe, expect, it } from "vitest"
import { checkoutRoot, linkSpecs, pluginAddArgv } from "../scripts/link-profile.mjs"

const root = checkoutRoot(import.meta.url)

describe("checkoutRoot", () => {
  it("gives the directory above scripts", () => {
    expect(checkoutRoot("file:///work/my-dsh-plugins/scripts/link-profile.mjs")).toBe(
      "/work/my-dsh-plugins",
    )
  })
})

describe("linkSpecs", () => {
  it("links the bundle first and the checkout root second", () => {
    expect(linkSpecs(root)).toEqual([
      `link:${join(root, "packages", "dsh-plugins")}`,
      `link:${root}`,
    ])
  })

  it("uses absolute paths", () => {
    for (const spec of linkSpecs(root)) expect(isAbsolute(spec.slice("link:".length))).toBe(true)
  })
})

describe("pluginAddArgv", () => {
  it("adds both links to the profile", () => {
    expect(pluginAddArgv("web", root)).toEqual([
      "plugin",
      "--profile",
      "web",
      "add",
      `link:${join(root, "packages", "dsh-plugins")}`,
      `link:${root}`,
    ])
  })

  it.each(["", "a/b", "a\\b", ".", "..", "node_modules"])(
    "refuses the profile name %j",
    (profile) => {
      expect(() => pluginAddArgv(profile, root)).toThrow("invalid profile name")
    },
  )
})
