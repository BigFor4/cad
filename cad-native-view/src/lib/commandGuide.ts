import type { TFunction } from 'i18next';
import type { DrawingCommandGuide } from '../types/editor';

// Command help in the user's language; the registry's English text is the fallback.
// Command names and aliases stay as typed at the command line.
export function localizeCommandGuide(items: DrawingCommandGuide[], t: TFunction) {
  return items.map((item) => ({
    ...item,
    category: t(`commandCategory.${item.category}`, { defaultValue: item.category }),
    name: t(`commandGuide.${item.command}.name`, { defaultValue: item.name }),
    syntax: t(`commandGuide.${item.command}.syntax`, { defaultValue: item.syntax }),
    description: t(`commandGuide.${item.command}.description`, {
      defaultValue: item.description,
    }),
  }));
}
