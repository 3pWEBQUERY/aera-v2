// Export shared design names and defaults only. No web runtime in the application.
import { readFileSync, writeFileSync } from 'node:fs';
import { presets, styles, kinds, fonts } from '../../web/components/website/presets.ts';
import {
  layouts,
  reserved,
  blockKinds,
  templates,
  hubPaths,
  layoutSections,
  extraSections,
  website,
} from '../../../packages/core/src/website.ts';
import { GIFT_MONTHS } from '../../../packages/core/src/gifts.ts';
import { PLATFORMS } from '../../../packages/core/src/channels.ts';
import { PROFILE_NETWORKS } from '../../../packages/core/src/link-page.ts';
if (process.argv[2] && process.argv[2] !== '--check') {
  const sites = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  for (const site of sites) website.parse(site);
  console.log(sites.length, 'Swift documents validated with the Web schema');
} else {
  const catalog =
    JSON.stringify(
      {
        templates,
        presets,
        styles,
        kinds,
        fonts,
        layouts,
        reserved: [...reserved],
        blockKinds,
        hubPaths,
        layoutSections,
        extraSections,
        months: GIFT_MONTHS,
        networks: [...new Set([...PLATFORMS, ...PROFILE_NETWORKS])],
      },
      null,
      2,
    ) + '\n';
  if (process.argv[2] === '--check') {
    if (catalog !== readFileSync('Config/Website.json', 'utf8'))
      throw new Error('Refresh Website.json with tsx Scripts/Website.mts');
  } else writeFileSync('Config/Website.json', catalog);
}
