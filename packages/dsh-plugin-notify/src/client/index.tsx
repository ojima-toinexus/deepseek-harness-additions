import { createMuteRegistry, MUTE_SERVICE } from "../shared/mute"
import { diffStatus, formatNotice, shouldNotify } from "../shared/notify"
import type { PwaClickMessage, PwaNotificationData } from "../shared/protocol"
import { OPEN_SESSION_PARAM, PWA_CLICK_MESSAGE } from "../shared/protocol"
import type { NoticeKind, NoticeSpec } from "../shared/types"
import {
  ACTIVITY_RETRY,
  type ActivityRemote,
  createActivityBridge,
  holdsForSubagents,
} from "./activity"
import { CONFIG_NAMESPACE, normalizeConfig } from "./config"
import { ACTIVITY_NAMESPACE, NOTIFY_CONTRIBUTION, PLUGIN_ID, PUSH_NAMESPACE } from "./contribution"
import { en, ja } from "./i18n"
import { createBrowserPushEnvironment, createPushController, type HostPushRemote } from "./push"
import { type Notifier, SettingsPage } from "./SettingsPage"
import {
  createNotificationSink,
  type NotificationConstructorLike,
  type NotificationSink,
  type RegistrationLike,
  type SinkSpec,
} from "./sink"
import { NOTIFY_CSS } from "./styles"
import type { ClientContext, NotifyConfig, SessionStatusMap, Translate } from "./types"

/** Cordis services required by the browser half. */
export const inject = [
  "sessions",
  "uiSession",
  "uiSession.sessionStatus",
  "uiWorkspace",
  "locale",
  "configForms",
  "slots",
  "remote",
]

const TEST_TAG = `${PLUGIN_ID}:test`

/**
 * Browser half. It mirrors the Session status map into notifications and owns
 * the per-device Web Push subscription. When push is on, the Host is the only
 * source of notifications for this device and the page only closes resolved
 * ones. A finished turn waits for the subagents of its Session, as the Host
 * activity stream reports them.
 */
export async function apply(ctx: ClientContext): Promise<void> {
  const t = ctx.locale.bind(CONFIG_NAMESPACE)
  const mute = createMuteRegistry()
  ctx.provide(MUTE_SERVICE, mute.service)

  ctx.effect(() => ctx.locale.register(CONFIG_NAMESPACE, { en, ja }), "notify: dictionaries")

  ctx.effect(() => {
    const tag = document.createElement("style")
    tag.dataset.plugin = PLUGIN_ID
    tag.dataset.pluginCss = `${PLUGIN_ID}/notify.css`
    tag.textContent = NOTIFY_CSS
    document.head.append(tag)
    return () => {
      tag.remove()
    }
  }, "notify: stylesheet")

  await ctx.remote.$mount(NOTIFY_CONTRIBUTION)
  const pushRemote = ctx.get(PUSH_NAMESPACE) as HostPushRemote | undefined
  if (pushRemote === undefined) {
    throw new Error("The notify push namespace is not mounted")
  }
  const activityRemote = ctx.get(ACTIVITY_NAMESPACE) as ActivityRemote | undefined
  if (activityRemote === undefined) {
    throw new Error("The notify activity namespace is not mounted")
  }

  const form = ctx.configForms.get<NotifyConfig>(CONFIG_NAMESPACE)
  let config = normalizeConfig(form.getSnapshot().value)

  const pushController = createPushController({
    remote: pushRemote,
    environment: createBrowserPushEnvironment(),
  })

  ctx.effect(() => {
    let previousPush = config.push
    const read = () => {
      const next = normalizeConfig(form.getSnapshot().value)
      config = next
      if (next.push === previousPush) return
      previousPush = next.push
      void pushController.refresh()
    }
    const off = form.subscribe(read)
    read()
    return off
  }, "notify: configuration")

  ctx.effect(() => pushController.start(), "notify: push presence")

  const activity = createActivityBridge({ remote: activityRemote, retry: ACTIVITY_RETRY })
  ctx.effect(() => activity.start(), "notify: subagent activity")

  const openSession = (sessionId: string) => {
    if (sessionId.length === 0) return
    ctx.uiWorkspace.openSession(sessionId)
  }

  const dataOf = (sessionId: string): PwaNotificationData => ({
    dshPwa: 1,
    openUrl:
      sessionId.length === 0 ? "./" : `./?${OPEN_SESSION_PARAM}=${encodeURIComponent(sessionId)}`,
    payload: { sessionId },
  })

  const clickData = (data: PwaNotificationData) => {
    const payload = data.payload
    if (isRecord(payload) && typeof payload.sessionId === "string") {
      openSession(payload.sessionId)
    }
    window.focus()
  }

  let windowSink: NotificationSink | undefined
  const sinkFor = async (): Promise<NotificationSink | undefined> => {
    const worker = serviceWorkerOf()
    if (worker !== undefined && worker.controller !== null) {
      const registration = await worker.ready
      return createNotificationSink({ kind: "registration", registration })
    }
    const Notification = windowNotification()
    if (Notification === undefined) return undefined
    windowSink ??= createNotificationSink({
      kind: "window",
      Notification,
      onClick: clickData,
    })
    return windowSink
  }

  const show = async (spec: NoticeSpec) => {
    const target = await sinkFor()
    if (target === undefined) return
    const data = dataOf(spec.sessionId)
    const sinkSpec: SinkSpec = {
      title: spec.title,
      body: spec.body,
      tag: spec.tag,
      data,
    }
    await target.show(sinkSpec)
  }

  const close = async (tag: string) => {
    const target = await sinkFor()
    if (target === undefined) return
    await target.close(tag)
  }

  const supported = (): boolean => typeof Notification !== "undefined"

  const permission = (): "granted" | "denied" | "default" | "unsupported" =>
    supported() ? Notification.permission : "unsupported"

  const request = async (): Promise<"granted" | "denied" | "default" | "unsupported"> => {
    if (!supported()) return "unsupported"
    if (Notification.permission !== "default") return Notification.permission
    try {
      return await Notification.requestPermission()
    } catch {
      return Notification.permission
    }
  }

  let autoRequested = false

  // A notification is the only way to tell the user about a background change,
  // so ask once per page load; Settings can always ask again with a gesture.
  const raise = async (spec: NoticeSpec) => {
    let state = permission()
    if (state === "default" && !autoRequested) {
      autoRequested = true
      state = await request()
    }
    if (state !== "granted") return
    await show(spec)
  }

  const pageState = () => ({
    visible: typeof document === "undefined" ? true : document.visibilityState !== "hidden",
    focused: typeof document === "undefined" ? true : document.hasFocus(),
  })

  const rowOf = (sessionId: string) => ctx.sessions.list.getSnapshot().byId[sessionId]

  const isListed = (sessionId: string) => {
    const row = rowOf(sessionId)
    return row !== undefined && row.origin !== "subagent"
  }

  const notifies = (sessionId: string, kind: NoticeKind) =>
    isListed(sessionId) &&
    mute.allows(sessionId, kind) &&
    !holdsForSubagents(config, activity.state.getSnapshot(), sessionId, kind)

  const titleOf = (sessionId: string) => {
    const row = rowOf(sessionId)
    return row?.title ?? row?.displayTitle ?? ""
  }

  const status = ctx.uiSession.sessionStatus
  let previous: SessionStatusMap | undefined

  const sync = () => {
    const next = status.getSnapshot()
    const diff = diffStatus(previous, next, {
      approval: config.approval,
      question: config.question,
      completion: config.completion,
      notifies,
    })
    previous = next
    for (const tag of diff.closed) void close(tag)
    if (pushController.state.getSnapshot() === "on") return
    if (!shouldNotify(config, pageState())) return
    for (const event of diff.opened) {
      void raise(formatNotice(event, titleOf(event.sessionId), { showDetail: config.showDetail }))
    }
  }

  ctx.effect(() => {
    const off = status.subscribe(sync)
    sync()
    return () => {
      off()
      void windowSink?.closeAll()
    }
  }, "notify: session status")

  ctx.effect(() => {
    const worker = serviceWorker()
    if (worker === undefined) return
    const listener = (event: MessageEvent) => {
      const message = event.data as PwaClickMessage | null
      if (message === null || typeof message !== "object") return
      if (message.type !== PWA_CLICK_MESSAGE) return
      const payload = message.payload
      if (!isRecord(payload) || typeof payload.sessionId !== "string") return
      openSession(payload.sessionId)
      window.focus()
    }
    worker.addEventListener("message", listener)
    return () => worker.removeEventListener("message", listener)
  }, "notify: notification clicks")

  ctx.effect(() => {
    const url = new URL(window.location.href)
    const sessionId = url.searchParams.get(OPEN_SESSION_PARAM)
    if (sessionId === null || sessionId.length === 0) return
    url.searchParams.delete(OPEN_SESSION_PARAM)
    window.history.replaceState(window.history.state, "", url)
    openSession(sessionId)
  }, "notify: open session link")

  const notifier: Notifier = {
    permission,
    request,
    test: async () => {
      const state = await request()
      if (state !== "granted") return false
      await show({ tag: TEST_TAG, title: t("testTitle"), body: t("testBody"), sessionId: "" })
      return true
    },
  }

  const translate: Translate = t

  // biome-ignore lint/correctness/noComponentHookFactories: the page closes over the shared form, translator and push controller
  const Page = () => (
    <SettingsPage form={form} t={translate} notifier={notifier} push={pushController} />
  )

  ctx.effect(
    () =>
      ctx.configForms.whileServed([CONFIG_NAMESPACE], () =>
        ctx.slots.inject("settings.section", () =>
          ctx.slots.register(
            {
              name: "settings.section",
              id: "notify",
              order: 61,
              label: () => t("nav"),
              locale: CONFIG_NAMESPACE,
            },
            Page,
          ),
        ),
      ),
    "notify: settings section",
  )
}

type ServiceWorkerLike = {
  readonly controller: unknown
  readonly ready: Promise<RegistrationLike>
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void
  removeEventListener(type: "message", listener: (event: MessageEvent) => void): void
}

function serviceWorker(): ServiceWorkerLike | undefined {
  const worker = (navigator as Navigator & { serviceWorker?: ServiceWorkerContainer }).serviceWorker
  if (worker === undefined) return undefined
  return worker as unknown as ServiceWorkerLike
}

function serviceWorkerOf(): { controller: unknown; ready: Promise<RegistrationLike> } | undefined {
  const worker = serviceWorker()
  if (worker === undefined) return undefined
  return { controller: worker.controller, ready: worker.ready }
}

function windowNotification(): NotificationConstructorLike | undefined {
  if (typeof Notification === "undefined") return undefined
  return Notification as unknown as NotificationConstructorLike
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}
