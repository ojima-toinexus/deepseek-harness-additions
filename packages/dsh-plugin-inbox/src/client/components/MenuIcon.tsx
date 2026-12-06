import { ICON_KEYS } from "../menus"
import { AlarmIcon, CheckIcon, SunIcon, UndoIcon } from "./icons"

export const MENU_ICONS = {
  [ICON_KEYS.settle]: CheckIcon,
  [ICON_KEYS.unsettle]: UndoIcon,
  [ICON_KEYS.snooze]: AlarmIcon,
  [ICON_KEYS.wake]: SunIcon,
} as const
