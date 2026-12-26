/**
 * Pola `type="number"` przyjmują przecinek tylko wtedy, gdy przeglądarka działa po polsku. Przy angielskim
 * systemie Chromium po cichu go odrzuca i z „19,99” robi 1999. Zamieniamy więc przecinek na kropkę,
 * którą przyjmuje każda wersja językowa.
 */
export function normalizeDecimalText(text: string): string {
  const compact = text.replace(/\s/g, "");
  // Ostatni z separatorów jest dziesiętny, wcześniejsze rozdzielają tysiące: „1.234,56” i „1,234.56”.
  const decimalAt = Math.max(compact.lastIndexOf(","), compact.lastIndexOf("."));
  return `${compact.slice(0, decimalAt).replace(/[.,]/g, "")}.${compact.slice(decimalAt + 1)}`;
}

export function installDecimalComma(target: Document = document): void {
  target.addEventListener("beforeinput", (event) => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement) || field.type !== "number" || !event.data?.includes(",")) return;
    event.preventDefault();
    target.execCommand("insertText", false, normalizeDecimalText(event.data));
  });
}
