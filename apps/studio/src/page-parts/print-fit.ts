import { SHEET_W } from '@turboslide/viewer/model';

/**
 * The print page's inline fit (gslides-parity SPEC-3 9.2 R1): runs as the parser reaches it,
 * before first paint, and writes `--k` on every `.ts-print-sheet` from its width over the sheet's
 * 1600 px, the same value the page's observer computes after hydration; a print layout ignores it
 * (`@media print` fixes `--k`). A module of its own, without React, so the proxy reads the exact
 * text and admits it by its hash (the page streams after the shell, and an inline script there
 * carries no nonce of ours).
 */
export const PRINT_FIT_SCRIPT = `(function(){try{var s=document.querySelectorAll('.ts-print-sheet');for(var i=0;i<s.length;i+=1){var w=s[i].clientWidth;if(w)s[i].style.setProperty('--k',String(w/${SHEET_W}))}}catch(e){}})();`;
