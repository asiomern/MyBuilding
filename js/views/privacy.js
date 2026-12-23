// "מדיניות פרטיות" (#/privacy). The view is shared with the terms of use: legal.js.
import * as doc from './privacy-text.js';
import { renderDoc } from './legal.js';
export { SEEN_KEY } from './legal.js';
export const render = (root) => renderDoc(root, doc, { acceptable: true });
