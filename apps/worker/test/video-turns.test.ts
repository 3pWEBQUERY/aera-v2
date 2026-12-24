import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { expect, it } from 'vitest';
import { createTurns } from '../src/video-turns';

/** T: angehalten. Ein laufendes «sleep» wartet meist (S) und gleich nach dem Start auch auf die Platte (D). */
const stateOf = (pid: number) => readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1]![0];

it('hält das lange Video an, solange ein kurzes läuft, und gibt ihm danach seinen Anteil', async () => {
  const turns = createTurns();
  const long = spawn('sleep', ['30']);
  turns.attach(long);
  const started: number[] = [];
  const short = () =>
    turns.short(async () => {
      started.push(performance.now());
      await wait(400);
      expect(turns.paused()).toBe(true);
      expect(stateOf(long.pid!)).toBe('T');
    });
  await short();
  await wait(20);
  expect(turns.paused()).toBe(false);
  expect(stateOf(long.pid!)).not.toBe('T');
  await short();
  // 400 ms Pause, danach mindestens 200 ms für das lange.
  expect(started[1]! - started[0]!).toBeGreaterThanOrEqual(590);
  expect(turns.pausedMs()).toBeGreaterThanOrEqual(790);

  // Wer erst während einer Pause beginnt, wartet ebenfalls.
  const next = spawn('sleep', ['30']);
  await turns.short(async () => {
    turns.attach(next);
    await wait(50);
    expect(stateOf(next.pid!)).toBe('T');
  });
  await wait(20);
  expect(stateOf(next.pid!)).not.toBe('T');
  for (const child of [long, next]) child.kill('SIGKILL');
});

it('macht nach einem Fehler weiter und lässt kurze ohne langes sofort laufen', async () => {
  const turns = createTurns();
  await expect(turns.short(() => Promise.reject(new Error('kaputt')))).rejects.toThrow('kaputt');
  expect(turns.paused()).toBe(false);
  await turns.short(() => wait(300));
  const start = performance.now();
  await turns.short(async () => {});
  expect(performance.now() - start).toBeLessThan(100);
});
