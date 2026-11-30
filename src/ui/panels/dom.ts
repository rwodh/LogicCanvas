/** Looks up an element declared in index.html; fails loudly if the markup and code drift apart. */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`index.html is missing the element #${id}`);
  return el as T;
}
