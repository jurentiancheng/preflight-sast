export function a(el: HTMLElement, v: string) { el.textContent = v; }
export function b(el: HTMLElement, v: string) { el.innerText = v; }
export function c(el: HTMLElement, v: string) { el.setAttribute('title', v); }
export function d(el: HTMLInputElement, v: string) { el.value = v; }
export function e(el: HTMLElement, v: string) { el.insertAdjacentText('beforeend', v); }
