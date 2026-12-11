// 已知误报（第 2 批）：这些写法在语法层与"未净化"完全同形，v1 不做数据流 → 会报。
// 属于"低误报"的可信度成本：宁可报，也不假装能看懂净化链。
export function a(el: HTMLElement, v: string) { el.innerHTML = DOMPurify.sanitize(v); }
export const B = (md: string) => <div dangerouslySetInnerHTML={{ __html: marked.parse(md) }} />;
export function c(el: HTMLElement, data: unknown) { el.innerHTML = template.render(data); }
export function d(el: HTMLElement, v: string) { el.innerHTML = purify.sanitize(v, { ALLOWED_TAGS: ['b'] }); }
