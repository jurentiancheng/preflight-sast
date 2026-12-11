// 已知误报：v1 不做数据流，看不出该值已被 DOMPurify 净化 → 会报
export const A = ({ html }: { html: string }) => <div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />;
export function B(el: HTMLElement, v: string) { el.innerHTML = DOMPurify.sanitize(v); }
