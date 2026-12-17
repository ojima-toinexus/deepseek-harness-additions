import { ACTIVITY_SERVICE } from "../shared/activity"

export const PLUGIN_ID = "@loutres/dsh-plugin-notify"

const PUSH_SERVICE = "notifyPush"

/** The Client namespace of the push Remote methods. */
export const PUSH_NAMESPACE = `remote.${PUSH_SERVICE}`

/** The Client namespace of the activity Remote stream. */
export const ACTIVITY_NAMESPACE = `remote.${ACTIVITY_SERVICE}`

const jsonCodec = {
  mode: "strict" as const,
  typeSymbol: `${PLUGIN_ID}/json`,
  create: () => ({ parse: (value: unknown) => value }),
}

function parameter(name: string) {
  return { name, wire: name, source: "json" as const, codec: jsonCodec }
}

function descriptor(
  service: string,
  name: string,
  parameters: readonly string[],
  extra: Record<string, unknown> = {},
) {
  return {
    id: `${PLUGIN_ID}#${name}`,
    service,
    namespace: service,
    method: name,
    invocation: { kind: "direct" as const },
    parameters: parameters.map(parameter),
    result: jsonCodec,
    ...extra,
  }
}

/**
 * Every Host Remote method the browser half calls. The registry takes one
 * contribution per package, so the push methods and the activity stream
 * share this one.
 */
export const NOTIFY_CONTRIBUTION = {
  package: PLUGIN_ID,
  descriptors: [
    descriptor(PUSH_SERVICE, "publicKey", []),
    descriptor(PUSH_SERVICE, "subscribe", ["subscription"]),
    descriptor(PUSH_SERVICE, "unsubscribe", ["endpoint"]),
    descriptor(PUSH_SERVICE, "presence", ["endpoint", "visible", "focused"]),
    descriptor(PUSH_SERVICE, "status", ["endpoint"]),
    descriptor(PUSH_SERVICE, "test", ["endpoint"]),
    descriptor(ACTIVITY_SERVICE, "watch", [], {
      mode: "stream",
      cancellation: { parameter: "signal" },
    }),
  ],
}
