// SVG 里的文字不会自动换行、省略，也没法在渲染前量宽度。图上统一用等宽字体，按字数估。

/** 等宽字体估宽：西文 0.6em，中日韩 1em */
export function estimateTextWidth(text: string, fontSize: number): number {
  let em = 0;
  for (const ch of text) em += ch.codePointAt(0)! > 0x2e80 ? 1 : 0.6;
  return em * fontSize;
}

/** 超出 maxWidth 时截断加省略号 */
export function truncateToWidth(
  text: string,
  maxWidth: number,
  fontSize: number
): string {
  if (estimateTextWidth(text, fontSize) <= maxWidth) return text;
  let out = '';
  for (const ch of text) {
    if (estimateTextWidth(out + ch + '…', fontSize) > maxWidth) break;
    out += ch;
  }
  return out.trimEnd() + '…';
}
