import { markSchema } from "../shared/schema"

export const INBOX_DOMAIN = {
  name: "inbox",
  version: 1,
  layout: "per-record",
  tables: {
    marks: { valueSchema: markSchema },
  },
} as const
