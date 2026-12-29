import type { Stage } from '@aera/core/shop';
import type { Messages } from '@/messages';

export function shipmentLabels(t: Messages['shop']): Record<Stage, string> {
  return {
    new: t.new,
    making: t.inProduction,
    ready: t.ready,
    sent: t.dispatched,
    done: t.completed,
    return_requested: t.returnRequested,
    return_approved: t.returnApproved,
    returned: t.returned,
    review: t.reviewNeeded,
  };
}
