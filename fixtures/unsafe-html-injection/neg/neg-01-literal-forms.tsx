export const A = () => <div dangerouslySetInnerHTML={{ __html: '<b>固定文案</b>' }} />;
export const B = () => <div dangerouslySetInnerHTML={{ __html: `<i>固定文案</i>` }} />;
export function C(el: HTMLElement) { el.innerHTML = '<b>ok</b>'; }
export function D(el: HTMLElement) { el.innerHTML = `<i>ok</i>`; }
export const E = () => <div {...{ dangerouslySetInnerHTML: { __html: '<b>ok</b>' } }} />;
