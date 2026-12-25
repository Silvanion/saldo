// Przeglądarki nie znają strony kodowej CP852, a w niej wyciągi MT940 zapisują PKO BP, ING i Millennium.
// Znaki dla bajtów 0x80–0xFF.
const CP852 =
  "ÇüéâäůćçłëŐőîŹÄĆÉĹĺôöĽľŚśÖÜŤťŁ×čáíóúĄąŽžĘę¬źČş«»░▒▓│┤ÁÂĚŞ╣║╗╝Żż┐└┴┬├─┼Ăă╚╔╩╦╠═╬¤đĐĎËďŇÍÎě┘┌█▄ŢŮ▀ÓßÔŃńňŠšŔÚŕŰýÝţ´\u00ad˝˛ˇ˘§÷¸°¨˙űŘř■\u00a0";

const decodeCp852 = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => (byte < 0x80 ? String.fromCharCode(byte) : CP852[byte - 0x80])).join("");

/** Polskie litery przemawiają za stroną kodową, inne znaki spoza ASCII przeciw niej. */
function polishScore(text: string): number {
  const nonAscii = text.match(/[^\x00-\x7f\u00a0]/g) || [];
  const polish = nonAscii.filter((char) => "ąćęłńóśźżĄĆĘŁŃÓŚŹŻ".includes(char)).length;
  return polish - (nonAscii.length - polish);
}

/**
 * Odczytuje plik z polskiego banku. Bank zwykle nie podaje kodowania, więc po UTF-8 (które rozpoznaje się
 * jednoznacznie) wygrywa strona kodowa dająca najwięcej polskich liter, a przy remisie Windows-1250.
 */
export function decodeBankFile(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    const candidates = [
      new TextDecoder("windows-1250").decode(buffer),
      new TextDecoder("iso-8859-2").decode(buffer),
      decodeCp852(new Uint8Array(buffer))
    ];
    return candidates.reduce((best, text) => (polishScore(text) > polishScore(best) ? text : best));
  }
}
