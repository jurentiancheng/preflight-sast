export function d4(ref: { current: HTMLElement | null }, n: number) {
  if (ref.current) ref.current.innerHTML = String(n);
}
