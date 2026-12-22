'use client';
import { IMAGE_MAX_BYTES, IMAGE_TYPES } from '@aera/core/onboarding';
import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { uploadImage } from '@/lib/upload';
import { errorText } from '@/messages';
import { useMessages } from './i18n';

/** Prüft ein Bild und lädt es hoch. `upload` ergibt die ID oder null, wenn es nicht geklappt hat. */
export function useUpload(purpose: 'public_image' | 'content') {
  const t = useMessages();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return {
    busy,
    error,
    valid(file: File) {
      const problem = !IMAGE_TYPES.includes(file.type)
        ? t.onboarding.imageType
        : file.size > IMAGE_MAX_BYTES
          ? t.onboarding.imageSize
          : '';
      setError(problem);
      return !problem;
    },
    async upload(file: File) {
      setBusy(true);
      try {
        return await uploadImage(file, purpose);
      } catch (err) {
        setError(errorText(t, err instanceof ApiError ? err.code : 'internal_error'));
        return null;
      } finally {
        setBusy(false);
      }
    },
  };
}
