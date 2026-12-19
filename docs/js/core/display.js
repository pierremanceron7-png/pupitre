// Préparation du MusicXML pour l'affichage. Les notes ne sont jamais modifiées :
// on ajoute seulement des identifiants, et on retire les noms d'instruments
// (« Piano », « Voice »…) pour laisser toute la largeur à la musique.

/** Coupe une longue indication (registration) en lignes courtes, pour qu'elle ne sorte pas de la page. */
export function wrapText(text, max = 30) {
  const lines = [];
  for (const word of text.trim().split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (last + ' ' + word).length <= max) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word);
  }
  // Pas de séparateur orphelin en début de ligne.
  for (let i = 1; i < lines.length; i++) if (/^[·,;:] /.test(lines[i])) { lines[i - 1] += ` ${lines[i][0]}`; lines[i] = lines[i].slice(2); }
  return lines.join('\n');
}

export function prepareForDisplay(xml) {
  let n = 0, k = 0;
  const strip = (a) => (a || '').replace(/\sid\s*=\s*("[^"]*"|'[^']*')/g, '');
  return xml
    .replace(/(<words(?:\s[^>]*)?>)([^<]{31,})(<\/words>)/g, (m, a, t, b) => a + wrapText(t) + b)
    .replace(/<part-(name|abbreviation)(-display)?(\s[^>]*)?>[\s\S]*?<\/part-\1\2>/g, (m, t, d) => (d ? '' : `<part-${t}></part-${t}>`))
    .replace(/<note(\s[^>]*)?>/g, (m, a) => `<note id="n${n++}"${strip(a)}>`)
    .replace(/<part\s[\s\S]*?<\/part>/g, (part) => {
      const p = k++; let i = 0;
      return part.replace(/<measure(\s[^>]*)?>/g, (m, a) => `<measure id="${p ? `x${p}-` : 'm'}${i++}"${strip(a)}>`);
    });
}
