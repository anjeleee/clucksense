import { useEffect } from 'react';
import { tokens } from '../theme/tokens.js';

const DEFAULT_DESCRIPTION =
  'CluckSense watches broiler pen cameras and flags unusual chicken behavior such as isolation, prolonged inactivity, and erratic movement for closer physical inspection.';

export function usePageMetadata({
  title,
  description = DEFAULT_DESCRIPTION,
  themeColor = tokens.colors.forest
}) {
  useEffect(() => {
    if (title) {
      document.title = title;
    }

    let descMeta = document.querySelector('meta[name="description"]');
    if (!descMeta) {
      descMeta = document.createElement('meta');
      descMeta.setAttribute('name', 'description');
      document.head.appendChild(descMeta);
    }
    descMeta.setAttribute('content', description);

    let themeMeta = document.querySelector('meta[name="theme-color"]');
    if (!themeMeta) {
      themeMeta = document.createElement('meta');
      themeMeta.setAttribute('name', 'theme-color');
      document.head.appendChild(themeMeta);
    }
    themeMeta.setAttribute('content', themeColor);
  }, [title, description, themeColor]);
}
