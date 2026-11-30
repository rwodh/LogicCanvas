export interface DialogButton {
  label: string;
  value: string;
  primary?: boolean;
}

export interface DialogOptions {
  title: string;
  /** Paragraphs of plain text. */
  lines?: string[];
  /** A scrollable list, one entry per row (e.g. every problem found in a file). */
  items?: string[];
  buttons: DialogButton[];
}

/**
 * Modal dialog built with textContent only, so text coming from a loaded file can never inject
 * markup. Resolves with the clicked button's value, or "cancel" for Esc.
 */
export function showDialog(opts: DialogOptions): Promise<string> {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'dialog';
    const h = document.createElement('h2');
    h.textContent = opts.title;
    dlg.append(h);
    for (const line of opts.lines ?? []) {
      const p = document.createElement('p');
      p.textContent = line;
      dlg.append(p);
    }
    if (opts.items && opts.items.length > 0) {
      const ul = document.createElement('ul');
      ul.className = 'dialog-items';
      for (const item of opts.items) {
        const li = document.createElement('li');
        li.textContent = item;
        ul.append(li);
      }
      dlg.append(ul);
    }
    const row = document.createElement('div');
    row.className = 'dialog-buttons';
    let result = 'cancel';
    for (const b of opts.buttons) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = b.label;
      if (b.primary) btn.classList.add('primary');
      btn.addEventListener('click', () => {
        result = b.value;
        dlg.close();
      });
      row.append(btn);
    }
    dlg.append(row);
    dlg.addEventListener('close', () => {
      dlg.remove();
      resolve(result);
    });
    document.body.append(dlg);
    dlg.showModal();
  });
}

/** Cancel / confirm question. true only when the user clicks the confirm button. */
export async function confirmDialog(
  title: string,
  lines: string[],
  confirmLabel: string,
  items?: string[],
): Promise<boolean> {
  const opts: DialogOptions = {
    title,
    lines,
    buttons: [
      { label: 'Cancel', value: 'cancel' },
      { label: confirmLabel, value: 'ok', primary: true },
    ],
  };
  if (items) opts.items = items;
  return (await showDialog(opts)) === 'ok';
}
