'use client';
import { uploadProblem, type UploadKind } from '@aera/core/uploads';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { uploadMedia, type UploadOptions } from '@/lib/upload';
import { errorText } from '@/messages';
import { useMessages } from './i18n';

/** Prüft eine Datei und lädt sie hoch. `upload` ergibt den Eintrag oder null, wenn es nicht geklappt hat. */
export function useUpload(
  purpose: UploadOptions['purpose'],
  conversationId?: string,
  forumId?: string,
  postId?: string,
  waitForVideo = false,
) {
  const t = useMessages();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const running = useRef<AbortController>(null);
  useEffect(() => () => running.current?.abort(), []);
  return {
    busy,
    progress,
    error,
    valid(file: File, kind: UploadKind = 'image') {
      const problem = uploadProblem(kind, file);
      setError(problem ? t.upload[problem][kind] : '');
      return !problem;
    },
    async upload(file: File, kind: UploadKind = 'image') {
      const controller = new AbortController();
      running.current = controller;
      setBusy(true);
      setProgress(0);
      try {
        return await uploadMedia(file, {
          kind,
          purpose,
          conversationId,
          waitForVideo,
          forumId,
          postId,
          signal: controller.signal,
          onProgress: setProgress,
        });
      } catch (err) {
        if (!controller.signal.aborted)
          setError(errorText(t, err instanceof ApiError ? err.code : 'internal_error'));
        return null;
      } finally {
        setBusy(false);
      }
    },
    cancel: () => running.current?.abort(),
  };
}
