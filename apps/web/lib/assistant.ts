import type { AssistantReport } from '@aera/core/assistant';
import type { Trigger } from '@aera/core/automations';
import type { Messages } from '@/messages';
import type { AutomationInput } from './types';

/** Ohne einzelnes Besuchertracking ist das ein Hinweis, keine gemessene Conversion-Rate. */
export function nextAction({ visits, buyers }: Pick<AssistantReport, 'visits' | 'buyers'>) {
  if (visits >= 50 && buyers * 50 < visits) return 'low';
  if (buyers > 0) return 'after';
  return visits === 0 ? 'quiet' : 'welcome';
}

export function messageWorkflow(
  name: string,
  trigger: Trigger,
  ...messages: [number, string][]
): AutomationInput {
  return {
    name,
    trigger,
    tier_ids: [],
    item_ids: [],
    enabled: false,
    once: trigger !== 'followed',
    steps: messages.map(([delay_hours, text]) => ({ type: 'message', delay_hours, text })),
  };
}

/** Die Zeitangaben beziehen sich auf das Ereignis, nicht auf den vorherigen Schritt. */
export function workflowTemplates({ automations, assistant: t }: Messages): AutomationInput[] {
  return [
    messageWorkflow(t.joined, 'member_started', [0, t.joinOne], [168, t.joinTwo]),
    messageWorkflow(t.follow, 'followed', [1, t.followOne], [72, t.followTwo]),
    messageWorkflow(t.care, 'purchased', [0, t.careOne], [168, t.careTwo]),
    messageWorkflow(t.farewell, 'member_ended', [24, t.bye]),
    ...automations.templates.map(({ name, trigger, delay_hours, text }) => ({
      ...messageWorkflow(name, trigger, [delay_hours, text]),
      // Die drei bisherigen Einzelvorlagen lassen sich wie bisher direkt einschalten.
      enabled: true,
    })),
  ];
}
