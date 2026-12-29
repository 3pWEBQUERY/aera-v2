import { TRIGGERS, AUTOMATION_STEPS_MAX } from '@aera/core/automations';
import { MESSAGE_MAX } from '@aera/core/inbox';
import { PAGE_LOCALES } from '@aera/core/translation';
import { expect, it } from 'vitest';
import { loadMessages } from '../messages';
import { messageWorkflow, nextAction, workflowTemplates } from './assistant';

it('empfiehlt einen Angebotstest erst ab 50 Besuchen und weniger als zwei Käufern pro 100 Besuche', () => {
  expect(nextAction({ visits: 0, buyers: 0 })).toBe('quiet');
  expect(nextAction({ visits: 49, buyers: 0 })).toBe('welcome');
  expect(nextAction({ visits: 50, buyers: 0 })).toBe('low');
  expect(nextAction({ visits: 100, buyers: 2 })).toBe('after');
  expect(nextAction({ visits: 101, buyers: 2 })).toBe('low');
});

it('stellt in jeder Sprache editierbare Vorlagen für alle Auslöser bereit und lässt Mehrteiler aus', async () => {
  for (const locale of PAGE_LOCALES) {
    const messages = await loadMessages(locale);
    const rules = workflowTemplates(messages);
    expect(new Set(rules.map((rule) => rule.trigger))).toEqual(new Set(TRIGGERS));
    expect(new Set(rules.map((rule) => rule.name)).size).toBe(rules.length);
    for (const rule of rules) {
      expect(rule.steps.length).toBeLessThanOrEqual(AUTOMATION_STEPS_MAX);
      if (rule.steps.length > 1) expect(rule.enabled).toBe(false);
      for (const step of rule.steps) {
        expect(step.type === 'message' && step.text).toContain('{name}');
        if (step.type === 'message') expect(step.text.length).toBeLessThanOrEqual(MESSAGE_MAX);
      }
    }
    const custom = messageWorkflow('Entwurf', 'tipped', [0, 'Hallo {name}!']);
    expect(custom.enabled).toBe(false);
    expect(custom.steps).toEqual([{ delay_hours: 0, type: 'message', text: 'Hallo {name}!' }]);
  }
});
