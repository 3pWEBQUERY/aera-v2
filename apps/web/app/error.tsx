'use client';
import { Brand } from '@/components/brand';
import { useMessages } from '@/components/i18n';

export default function ErrorPage() {
  const t = useMessages().crash;
  return (
    <div className="gate-in" style={{ minHeight: '100dvh' }}>
      <Brand />
      <main className="gate-box" id="inhalt">
        <h1>{t.title}</h1>
        <p className="lead">{t.lead}</p>
        <button type="button" className="btn primary" onClick={() => location.reload()}>
          {t.retry}
        </button>
      </main>
    </div>
  );
}
