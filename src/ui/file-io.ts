/** Browser glue for Save and Open. Not unit-tested (needs the DOM); see docs/MANUAL-TEST-M2.md. */

export function downloadTextFile(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function readTextFile(file: File): Promise<string> {
  return file.text();
}
