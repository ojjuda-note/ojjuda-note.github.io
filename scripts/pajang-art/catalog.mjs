// Resolve the exact cell used by the application, including corrected individual portraits.
import {characterSprite, hiddenCharacterId, roster} from '../../features/pajang/src/app/profile-character.tsx';
const cells = [];
for (const {id} of [...roster, {id: hiddenCharacterId}]) {
  for (const form of ['mini', 'full']) cells.push({id, form, ...characterSprite(id, form)});
}
console.log(JSON.stringify(cells));
