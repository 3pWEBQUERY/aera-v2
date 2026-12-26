import { readFileSync, writeFileSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';
import { legalDe } from '../../web/legal/de';
import { LEGAL_VERSION } from '../../../packages/core/src/legal';

const { operator, key } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
if (!/^pk_(live|test)_[a-zA-Z0-9]+$/.test(key) || !operator.address)
  throw Error('Öffentliche App-Angaben fehlen');
const content = {
  version: LEGAL_VERSION,
  stripe: key,
  contact: operator.email,
  pages: legalDe(operator).pages,
};
const target = 'apps/ios/Ovateo/MemberInfo.json';
async function generate() {
  const options = await resolveConfig(target);
  const data = await format(JSON.stringify(content), { ...options, filepath: target });
  writeFileSync(target, data);
}
void generate();
