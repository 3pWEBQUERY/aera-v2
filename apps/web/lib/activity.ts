import type { Messages } from '@/messages';
import type { StudioActivity } from './types';

/** Satz zu einer Aktivität. Eine Art, die diese Fassung noch nicht kennt, gilt als Kauf, statt dass die Seite abstürzt. */
export const activityText = (
  texts: Messages['studio']['board']['did'],
  { kind, label }: Pick<StudioActivity, 'kind' | 'label'>,
) => (Object.hasOwn(texts, kind) ? texts[kind] : texts.purchase)(label ?? '');
