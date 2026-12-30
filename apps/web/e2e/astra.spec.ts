import { expect, expectAccessible, newEmail, openArea, shot, signIn, test } from './helpers';

test('Astra erscheint nur für Creator und führt Sprache und Studio-Text im selben Verlauf', async ({
  page,
}) => {
  test.setTimeout(95000);
  await page.addInitScript(() => {
    class Recognition {
      onresult?: (event: object) => void;
      onend?: () => void;
      start() {
        document.documentElement.dataset.recording = 'true';
      }
      stop() {
        const result = Object.assign([{ transcript: 'Mit Leidenschaft für Musik', confidence: 0.97 }], {
          isFinal: true,
        });
        this.onresult?.({ results: [result] });
        this.onend?.();
      }
      abort() {}
    }
    Object.defineProperty(window, 'SpeechRecognition', { value: Recognition, configurable: true });
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        cancel() {},
        speak(msg: SpeechSynthesisUtterance) {
          document.documentElement.dataset.reply = msg.text;
          setTimeout(() => msg.onend?.(new Event('end') as SpeechSynthesisEvent), 100);
        },
      },
      configurable: true,
    });
  });
  const launcher = page.getByRole('button', { name: 'Astra öffnen' });
  await page.goto('/anmelden');
  await expect(launcher).toHaveCount(0);
  await openArea(page);
  await expect(launcher).toBeVisible();
  const response = await page.goto('/studio');
  expect(response!.headers()['permissions-policy']).toContain('microphone=(self)');
  await expect(launcher.locator('svg[data-mood]')).toHaveAttribute('data-mood', 'sleeping');
  await shot(page, 'astra-sleep');
  await launcher.click();
  const panel = page.locator('#astra-panel');
  await expect(panel).toContainText('Astra 6.3');
  await shot(page, 'astra-consent');
  await panel.getByRole('button', { name: 'Astra aktivieren' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-recording', 'true');
  await panel.getByRole('button', { name: 'Mit Astra sprechen' }).click();
  await expect(
    launcher.or(page.getByRole('button', { name: 'Schliessen', exact: true })).first(),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-recording', 'true');
  await expect(panel.getByRole('status')).toContainText('Ich höre zu');
  await shot(page, 'astra-listening');
  await panel.getByRole('button', { name: 'Spracheingabe beenden' }).click();
  const confirm = panel.getByRole('button', { name: 'Änderungen bestätigen' });
  await expect(confirm).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-reply', /Meine Idee/);
  const profile = async () => (await (await page.request.get('/v1/creators/me')).json()).bio;
  expect(await profile()).not.toBe('Mit Leidenschaft für Musik');
  await shot(page, 'astra-plan');
  await panel.getByRole('link', { name: 'Verlauf und Aufgaben' }).click();
  await expect(page).toHaveURL(/studio\/assistent/);
  await expect(panel.getByText('Mit Leidenschaft für Musik', { exact: true })).toBeVisible();
  await confirm.click();
  await expect(panel.getByText('Erledigt', { exact: true })).toBeVisible();
  expect(await profile()).toBe('Mit Leidenschaft für Musik');
  await panel.getByRole('textbox').fill('Musik und Reisen');
  await panel.getByRole('button', { name: 'Senden', exact: true }).click();
  await expect(confirm).toBeVisible();
  await panel.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(panel.getByText('Abgebrochen')).toBeVisible();
  expect(await profile()).toBe('Mit Leidenschaft für Musik');
  await page.reload();
  await expect(panel.locator('article')).toHaveCount(2);
  await expect(panel).toContainText('Sprache ·');
  await expect(panel).toContainText('Text ·');
  await shot(page, 'astra-studio');
  await expectAccessible(page);
  await panel.getByRole('button', { name: 'Einstellungen' }).click();
  await panel.getByRole('button', { name: 'Verlauf löschen' }).click();
  await panel.getByRole('button', { name: 'Verlauf löschen' }).click();
  await expect(panel.locator('article')).toHaveCount(0);
  expect(await profile()).toBe('Mit Leidenschaft für Musik');
});

test('Astra bleibt bei einem reinen Mitgliedskonto verborgen', async ({ page }) => {
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  await expect(page.getByRole('button', { name: 'Astra öffnen' })).toHaveCount(0);
});

test('Astra aktualisiert den offenen Website-Editor und respektiert ungesicherte Änderungen', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined });
    Object.defineProperty(window, 'SpeechRecognition', { value: undefined });
  });
  await openArea(page);
  await page.goto('/studio/website');
  const open = page.getByRole('button', { name: 'Astra öffnen' });
  const panel = page.locator('#astra-panel');
  await open.click();
  await panel.getByRole('button', { name: 'Astra aktivieren' }).click();
  await expect(panel.getByText(/Dieser Browser unterstützt/)).toBeVisible();
  const text = panel.getByRole('textbox');
  await text.fill('Nenne die Website Studio Nord');
  await text.press('Enter');
  await panel.getByRole('button', { name: 'Änderungen bestätigen' }).click();
  await expect(panel.getByText('Erledigt')).toBeVisible();
  await expect(page.locator('.we-viewport .ow-head .word')).toContainText('Studio Nord');
  await expect(page.locator('.we-status')).toHaveText('Entwurf gesichert');
  await panel.getByRole('button', { name: 'Schliessen' }).click();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.locator('.we-tabs').getByText('Vorlagen', { exact: true }).click();
  await page
    .locator('.we-templates')
    .getByRole('button', { name: /Magazin/ })
    .click();
  await expect(page.locator('[data-website-unsaved]')).toHaveCount(1);
  await open.click();
  await text.fill('Nenne die Website Studio Süd');
  await text.press('Enter');
  await expect(panel.locator('article')).toHaveCount(2);
  await panel.getByRole('button', { name: 'Änderungen bestätigen' }).click();
  await expect(panel.getByRole('alert')).toContainText('Sichere zuerst');
  await expect(page.locator('.we-status')).toHaveText('Ungesichert');
});
