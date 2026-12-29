'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useArea } from './area';
import { FAN_PATH } from './head';
import { useSaleProgress } from './sale-progress';

export type Preview = (event: { preventDefault(): void }, target: string) => void;

/** Eine konkrete nächste Aktion. Der Server allein entscheidet, ob es einen Verkauf gab. */
export function FirstSale({ onPreview }: { onPreview?: Preview }) {
  const { data, open, say } = useArea();
  const { creator, home, payout, tiers, user } = data;
  const { area } = useMessages();
  const t = area.firstSale;
  const { hidden, toggle, visited, usedLink, linkUsed } = useSaleProgress(creator);
  const [manual, setManual] = useState(false);
  const step = home?.first_sale;
  if (!step || user.team) return null;
  if (hidden)
    return (
      <div className="sale-hidden">
        <button type="button" className="btn small quiet" onClick={toggle}>
          {t.show}
        </button>
      </div>
    );

  const share = async () => {
    const { url, name } = creator;
    if (navigator.share) {
      try {
        await navigator.share({ title: name, url });
        linkUsed();
        return;
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      say(area.copied);
      setManual(false);
      linkUsed();
    } catch {
      setManual(true);
      say(area.copyFailed(url));
    }
  };

  const style = 'btn small primary';
  const preview = `${FAN_PATH}?verkauf=1`;
  const next = () => {
    switch (step) {
      case 'offer': {
        const draft = home.tasks.some((item) => item.kind === 'checklist')
          ? tiers.find((tier) => tier.status === 'draft')
          : null;
        return {
          text: draft ? area.checklist.tiersDraft(draft.name) : t.offer,
          action: (
            <button
              type="button"
              className={style}
              onClick={() => open(draft ? { kind: 'tier', id: draft.id } : { kind: 'offer' })}
            >
              {draft ? area.checklist.tiers : t.create}
            </button>
          ),
        };
      }
      case 'payout': {
        const waiting = payout.status === 'verifying';
        const issue = home.tasks.find(
          (item) => item.kind === 'review' || item.kind === 'payout_requirements',
        );
        return {
          text:
            issue?.title ??
            (waiting
              ? payout.holder === 'guardian'
                ? area.checklist.payoutGuardianWait
                : area.checklist.payoutWait
              : t.payout),
          action: (
            <button type="button" className={style} onClick={() => open({ kind: 'payout' })}>
              {waiting || payout.review_status === 'rejected' ? area.checklist.view : area.checklist.payout}
            </button>
          ),
        };
      }
      case 'preview':
        return {
          text: usedLink ? t.wait : visited ? t.shareText : t.previewText,
          action: (
            <>
              <Link
                href={preview}
                prefetch={false}
                className={visited ? 'btn small' : style}
                onNavigate={onPreview && ((event) => onPreview(event, preview))}
              >
                {t.preview}
              </Link>
              {visited && (
                <button type="button" className={usedLink ? 'btn small' : style} onClick={share}>
                  <Icon name="link" size={16} />
                  {t.share}
                </button>
              )}
            </>
          ),
        };
      case 'confirmed':
        return {
          text: t.confirmed,
          action: (
            <Link
              className="btn small"
              href="/studio/einnahmen"
              onNavigate={onPreview && ((event) => onPreview(event, '/studio/einnahmen'))}
            >
              {t.income}
            </Link>
          ),
        };
    }
  };
  const { text, action } = next();
  return (
    <section aria-label={t.title} className="first-sale">
      <div>
        <strong>{t.title}</strong>
        <p className="sub" aria-live="polite">
          {text}
        </p>
        {manual && step === 'preview' && (
          <input
            readOnly
            aria-label={area.copy}
            value={creator.url}
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
      </div>
      <div className="sale-actions">{action}</div>
      <button type="button" className="icon-btn" onClick={toggle} aria-label={t.hide} title={t.hide}>
        <Icon name="close" size={16} />
      </button>
    </section>
  );
}
