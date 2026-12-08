// =====================================================================
// ArachnoForge — src/utils/mathTokenizer.js (V47)
// Scanner puro per testo misto a formule KaTeX (`$...$` / `$$...$$`) che
// preserva `\$` come `$` letterale senza catturare formule successive.
// =====================================================================

export function tokenizeMath(text) {
  const src = String(text ?? '');
  if (!src) return [];
  if (!src.includes('$')) return [{ type: 'text', value: src }];

  const tokens = [];
  let textBuf = '';
  let i = 0;

  const flushText = () => {
    if (textBuf) {
      tokens.push({ type: 'text', value: textBuf });
      textBuf = '';
    }
  };

  while (i < src.length) {
    if (src[i] === '\\' && src[i + 1] === '$') {
      textBuf += '$';
      i += 2;
      continue;
    }
    if (src[i] === '$') {
      if (src[i + 1] === '$') {
        const end = src.indexOf('$$', i + 2);
        if (end > i + 2) {
          const expr = src.slice(i + 2, end).trim();
          if (expr) {
            flushText();
            tokens.push({ type: 'math', display: true, value: expr });
            i = end + 2;
            continue;
          }
        }
      } else {
        // Inline `$...$`: non attraversa newline né `\$`
        let j = i + 1;
        let found = -1;
        while (j < src.length) {
          if (src[j] === '\n') break;
          if (src[j] === '\\' && src[j + 1] === '$') {
            j += 2;
            continue;
          }
          if (src[j] === '$') {
            found = j;
            break;
          }
          j += 1;
        }
        if (found > i + 1) {
          const inner = src.slice(i + 1, found).trim();
          // Evita falsi positivi su importi tipo "$10 ... $20" se l'inizio è solo cifra e spazio
          const looksLikeCurrencyPair = /^\d+(?:[.,]\d+)?\s/.test(inner) && !/[\\^_{}=+\-*/()a-zA-Z]/.test(inner);
          if (inner && !looksLikeCurrencyPair) {
            flushText();
            tokens.push({ type: 'math', display: false, value: inner.replace(/\\\$/g, '$') });
            i = found + 1;
            continue;
          }
        }
      }
    }
    textBuf += src[i];
    i += 1;
  }

  flushText();
  return tokens.length > 0 ? tokens : [{ type: 'text', value: src }];
}
