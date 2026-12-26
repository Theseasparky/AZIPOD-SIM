// The icons of the app: symbols in index.html, drawn in the colour and at the size of the text they stand in. One is never
// all there is to a button: that has a word beside it, or a name of its own.
export type IconId = 'up' | 'down' | 'left' | 'right' | 'ccw' | 'cw' | 'warn' | 'zoom';
/** The markup of an icon. Read out only when it is given a name. */
export const icon = (id: IconId, name = '') => `<svg class="i${/^(up|down|left|right)$/.test(id) ? ' tri' : ''}" ${name ? `role="img" aria-label="${name}"` : 'aria-hidden="true"'}><use href="#i-${id}"/></svg>`;
