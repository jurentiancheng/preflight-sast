export function renderRows(el: HTMLElement, rows: string[]) {
  el.innerHTML = '';
  el.innerHTML += rows.map((r) => `<li>${r}</li>`).join('');
}
