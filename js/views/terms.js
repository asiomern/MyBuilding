// "תנאי שימוש" (#/terms). The view is shared with the privacy policy: legal.js.
import * as doc from './terms-text.js';
import { renderDoc } from './legal.js';
export const render = (root) => renderDoc(root, doc, { acceptable: true });
