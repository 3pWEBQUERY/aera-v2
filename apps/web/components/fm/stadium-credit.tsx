import { photoSource, type StadiumPhoto } from '@aera/core/fm-stadiums';
import { useMessages } from '../i18n';

export function StadiumCredit({ photo }: { photo: StadiumPhoto }) {
  const { fm: t } = useMessages();
  return (
    <small className="fm-stadium-credit">
      <a href={photoSource(photo)} rel="noreferrer" target="_blank" title={photo.file}>
        {photo.file.replace(/\.jpe?g$/i, '')}
      </a>
      {' · '}
      {photo.credit}
      {' · '}
      <a href={photo.link} rel="license noreferrer" target="_blank">
        {photo.license}
      </a>
      {' · '}
      {t.stadiumCredit}
    </small>
  );
}
