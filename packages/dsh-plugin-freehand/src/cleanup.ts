import type { Context } from "@deepseek-ai/cordis"
import type {} from "@deepseek-ai/dsh-session"
import type {} from "@deepseek-ai/dsh-session-persistence"
import { type CleanupDeps, sweepFreehandHome } from "./agent/cleanup"
import { messageOf } from "./agent/output"
import { ownFiles } from "./agent/own-files"
import type { CleanupOptions } from "./config"
import { cleanupSummary, hasCleanupWork } from "./core/cleanup"

export function startCleanup(ctx: Context, options: CleanupOptions, root: string): Promise<void> {
  return new Promise((resolve) => {
    ctx.inject(["sessions", "sessionPersistence"], (scoped) => {
      const deps: CleanupDeps = {
        files: ownFiles(root),
        now: () => Date.now(),
        storedSessionIds: async () =>
          new Set(
            (await scoped.sessionPersistence.list()).map((snapshot) => String(snapshot.header.id)),
          ),
        liveSessionIds: () => new Set(scoped.sessions.list().map((session) => String(session.id))),
      }
      const sweep = (): Promise<void> =>
        sweepFreehandHome(deps, root, options)
          .then((plan) => {
            if (hasCleanupWork(plan)) {
              scoped.logger.info(`freehand: cleanup removed ${cleanupSummary(plan)}`)
            }
          })
          .catch((error: unknown) => {
            scoped.logger.error(`freehand: cleanup failed: ${messageOf(error)}`)
          })
      void sweep().then(resolve)
      scoped.effect(() => {
        const timer = setInterval(() => void sweep(), options.intervalMinutes * 60 * 1000)
        return () => clearInterval(timer)
      }, "freehand.cleanup")
    })
  })
}
