export interface TableRow { innerHTML: string }
export const row: TableRow = { innerHTML: 'placeholder' };
export function read(el: HTMLElement): string { return el.innerHTML; }
export function compare(el: HTMLElement): boolean { return el.innerHTML === ''; }
export function len(el: HTMLElement): number { return el.innerHTML.length; }
