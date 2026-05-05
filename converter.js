const CHORD_RE = /^[A-G][#b]?(m(?:aj)?|M(?:aj)?|dim|aug|sus\d*|add\d*)?(\d+)?(\/[A-G][#b]?)?$/;
const PAREN_CHORD_RE = /^\([A-G][#b]?(m(?:aj)?|M(?:aj)?|dim|aug|sus\d*|add\d*)?(\d+)?(\/[A-G][#b]?)?\)$/;

const SECTION_KEYWORDS = [
  'chorus', 'refrain', 'refrein', 'refrijn', 'verse', 'vers', 'couplet',
  'bridge', 'brug', 'intro', 'outro', 'slot', 'tussenspel', 'interlude',
  'coda', 'tag', 'aansluitend', 'pre-chorus', 'prechorus', 'break',
  'instrumental', 'vamp', 'deel'
];

// Verse/Chorus section names get stripped when artist info is present
const STRIP_SECTION_RE = /^(verse|chorus)\s*\d*$/i;

function isChord(token) {
  return CHORD_RE.test(token) || PAREN_CHORD_RE.test(token);
}

function isChordLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return false;
  const tokens = trimmed.split(/\s+/);
  return tokens.length > 0 && tokens.every(isChord);
}

function isHeaderLine(line) {
  const trimmed = line.trim();
  if (trimmed.startsWith('[')) return true;
  const lower = trimmed.toLowerCase();
  return SECTION_KEYWORDS.some(kw => {
    if (lower === kw) return true;
    // keyword followed by space+number or colon — but not a full sentence
    if ((lower.startsWith(kw + ' ') || lower.startsWith(kw + ':')) && trimmed.length < 60) return true;
    return false;
  });
}

function parseHeader(content) {
  // Separate trailing annotation like " (play loud)" from the main content
  const annotMatch = content.match(/^(.*?)(\s*\([^)]*\))$/);
  const main = annotMatch ? annotMatch[1].trim() : content.trim();
  const annotation = annotMatch ? annotMatch[2] : '';

  const colonIdx = main.indexOf(': ');
  if (colonIdx !== -1) {
    const sectionPart = main.slice(0, colonIdx).trim();
    const artistPart = main.slice(colonIdx + 2).trim();
    if (STRIP_SECTION_RE.test(sectionPart)) {
      return artistPart + annotation;
    }
    return main + annotation;
  }

  return main + annotation;
}

function parseChordLine(line) {
  const chords = [];
  let i = 0;
  while (i < line.length) {
    if (line[i] === ' ') { i++; continue; }
    let j = i;
    while (j < line.length && line[j] !== ' ') j++;
    const token = line.slice(i, j);
    if (isChord(token)) chords.push({ chord: token, position: i });
    i = j;
  }
  return chords;
}

function insertChordsIntoLyric(chordLine, lyricLine) {
  const chords = parseChordLine(chordLine);
  if (chords.length === 0) return lyricLine;

  let result = '';
  let lyricPos = 0;

  for (const { chord, position } of chords) {
    if (position >= lyricLine.length) {
      // Chord falls past end of lyric — flush remaining lyric then append chord
      result += lyricLine.slice(lyricPos);
      lyricPos = lyricLine.length;
      result += `[${chord}]`;
    } else {
      result += lyricLine.slice(lyricPos, position);
      result += `[${chord}]`;
      lyricPos = position;
    }
  }
  result += lyricLine.slice(lyricPos);
  return result;
}

function chordsToInline(chords) {
  return chords.map(c => `[${c.chord}]`).join('');
}

function extractHeaderContent(line) {
  const trimmed = line.trim();
  // Bracket header: [Content] optional (annotation)
  const bracketMatch = trimmed.match(/^\[([^\]]+)\](\s*\(.*\))?$/);
  if (bracketMatch) {
    return bracketMatch[1] + (bracketMatch[2] || '');
  }
  // Also handle [Content] (annotation) where annotation has nested parens
  const looseBracket = trimmed.match(/^\[([^\]]+)\](.*)?$/);
  if (looseBracket) {
    return looseBracket[1] + (looseBracket[2] || '').trim();
  }
  // Keyword header (no brackets)
  return trimmed;
}

function convert(input) {
  const lines = input.split('\n');
  const output = [];
  let i = 0;
  let lastWasBlank = false;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Blank line — collapse consecutive blanks to one
    if (!trimmed) {
      if (!lastWasBlank) output.push('');
      lastWasBlank = true;
      i++;
      continue;
    }
    lastWasBlank = false;

    // Section header
    if (isHeaderLine(line)) {
      const content = extractHeaderContent(line);
      output.push(`{comment: ${parseHeader(content)}}`);
      i++;
      continue;
    }

    // Chord line
    if (isChordLine(line)) {
      const chords = parseChordLine(line);
      const next = i + 1 < lines.length ? lines[i + 1] : '';
      const nextTrimmed = next.trim();

      if (!nextTrimmed || isHeaderLine(next) || isChordLine(next)) {
        // Standalone chord(s) — next line is blank, a header, or another chord line
        output.push(chordsToInline(chords));
        i++;
      } else if (nextTrimmed.startsWith('(')) {
        // Annotation line follows the chord (parens with non-chord content)
        output.push(chordsToInline(chords) + nextTrimmed);
        i += 2;
      } else {
        // Lyric line follows
        output.push(insertChordsIntoLyric(line, next));
        i += 2;
      }
      continue;
    }

    // Regular lyric / text line
    output.push(line);
    i++;
  }

  return output.join('\n');
}
