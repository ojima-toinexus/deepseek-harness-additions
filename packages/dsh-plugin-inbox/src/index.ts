import type { Context } from "@deepseek-ai/cordis"
import z from "@deepseek-ai/schemastery"
import { createInboxApi } from "./host/api"
import { type ContentSearchScope, trackContentSearch } from "./host/content-search"
import type { MarkTable } from "./host/contract"
import { INBOX_DOMAIN } from "./host/domain"
import { activityProjection } from "./host/projection"
import { InboxRemoteService } from "./host/remote"
import { createInboxService } from "./host/service"

export const name = "inbox"

export const inject = ["storageDomain", "sessionProjections"]

export interface Config {
  autoSettleDays: number
}

export const Config = z.object({
  autoSettleDays: z
    .number()
    .step(1)
    .min(0)
    .max(365)
    .default(7)
    .description(
      "Days without a prompt or a finished turn before a session settles by itself. 0 turns it off.",
    ),
})

interface OpenDomain {
  table(name: "marks"): MarkTable
  close(): Promise<void>
}

interface HostServices {
  readonly storageDomain: {
    open(spec: typeof INBOX_DOMAIN): Promise<OpenDomain>
  }
  readonly sessionProjections: {
    register(definition: typeof activityProjection): Promise<unknown>
  }
}

export async function apply(ctx: Context, config: Config): Promise<void> {
  const services = ctx as unknown as HostServices
  await services.sessionProjections.register(activityProjection)
  const domain = await services.storageDomain.open(INBOX_DOMAIN)
  ctx.effect(() => () => domain.close(), "inbox: storage domain")
  const service = createInboxService({
    marks: domain.table("marks"),
    clock: { now: Date.now },
    settings: { autoSettleDays: config.autoSettleDays },
    capabilities: { contentSearch: false },
  })
  new InboxRemoteService(ctx, createInboxApi(service))
  ctx.inject(["sessionQuery"], (child) =>
    trackContentSearch(child as unknown as ContentSearchScope, service),
  )
}
