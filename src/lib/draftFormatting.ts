export type DraftFontId = 'source-serif' | 'lora' | 'fraunces' | 'sans' | 'mono';
export type DraftFontSize = 14 | 16 | 18 | 20 | 22;
export type DraftLineHeight = '1.5' | '1.75' | '2.0';
export type DraftTextAlign = 'left' | 'center' | 'justify';
export type ParagraphBlockAction = 'body' | 'h1' | 'h2' | 'quote' | 'bullet' | 'numbered' | 'break';

export interface DraftTypographyStyle {
  fontId: DraftFontId;
  fontSize: DraftFontSize;
  lineHeight: DraftLineHeight;
  textAlign: DraftTextAlign;
  paragraphSpacing: boolean;
}

export const DRAFT_FONT_OPTIONS: Array<{
  id: DraftFontId;
  label: string;
  fontFamily: string;
}> = [
  {
    id: 'source-serif',
    label: 'Serif · Source Serif',
    fontFamily: '"Source Serif 4", Georgia, serif',
  },
  {
    id: 'lora',
    label: 'Serif · Lora',
    fontFamily: '"Lora", Georgia, serif',
  },
  {
    id: 'fraunces',
    label: 'Serif · Fraunces',
    fontFamily: '"Fraunces", Georgia, serif',
  },
  {
    id: 'sans',
    label: 'Sans · Plus Jakarta',
    fontFamily: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
  },
  {
    id: 'mono',
    label: 'Typewriter · Mono',
    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  },
];

export const DRAFT_FONT_SIZES: DraftFontSize[] = [14, 16, 18, 20, 22];

export const DEFAULT_DRAFT_STYLE: DraftTypographyStyle = {
  fontId: 'source-serif', // Serif default
  fontSize: 16,
  lineHeight: '1.75',
  textAlign: 'left',
  paragraphSpacing: true,
};

const STORAGE_KEY = 'draftline_editor_typography_v1';

export function loadDraftTypography(): DraftTypographyStyle {
  if (typeof window === 'undefined') return DEFAULT_DRAFT_STYLE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_DRAFT_STYLE;
    const parsed = JSON.parse(raw) as Partial<DraftTypographyStyle>;
    const validFont = DRAFT_FONT_OPTIONS.some((f) => f.id === parsed.fontId)
      ? (parsed.fontId as DraftFontId)
      : DEFAULT_DRAFT_STYLE.fontId;
    const validSize = DRAFT_FONT_SIZES.includes(parsed.fontSize as DraftFontSize)
      ? (parsed.fontSize as DraftFontSize)
      : DEFAULT_DRAFT_STYLE.fontSize;
    const validLh =
      parsed.lineHeight === '1.5' || parsed.lineHeight === '1.75' || parsed.lineHeight === '2.0'
        ? parsed.lineHeight
        : DEFAULT_DRAFT_STYLE.lineHeight;
    const validAlign =
      parsed.textAlign === 'left' ||
      parsed.textAlign === 'center' ||
      parsed.textAlign === 'justify'
        ? parsed.textAlign
        : DEFAULT_DRAFT_STYLE.textAlign;

    return {
      fontId: validFont,
      fontSize: validSize,
      lineHeight: validLh,
      textAlign: validAlign,
      paragraphSpacing:
        typeof parsed.paragraphSpacing === 'boolean'
          ? parsed.paragraphSpacing
          : DEFAULT_DRAFT_STYLE.paragraphSpacing,
    };
  } catch {
    return DEFAULT_DRAFT_STYLE;
  }
}

export function saveDraftTypography(style: DraftTypographyStyle): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(style));
  } catch {
    // Ignore storage quota errors
  }
}

export function getDraftFontFamily(fontId: DraftFontId): string {
  return (
    DRAFT_FONT_OPTIONS.find((f) => f.id === fontId)?.fontFamily ||
    DRAFT_FONT_OPTIONS[0].fontFamily
  );
}

const FONT_CLASS_MAP: Record<DraftFontId, string> = {
  'source-serif': "font-['Source_Serif_4',Georgia,serif]",
  lora: "font-['Lora',Georgia,serif]",
  fraunces: "font-['Fraunces',Georgia,serif]",
  sans: 'font-sans',
  mono: 'font-mono',
};

const SIZE_CLASS_MAP: Record<DraftFontSize, string> = {
  14: 'text-[14px]',
  16: 'text-[16px]',
  18: 'text-[18px]',
  20: 'text-[20px]',
  22: 'text-[22px]',
};

const LEADING_CLASS_MAP: Record<DraftLineHeight, string> = {
  '1.5': 'leading-[1.5]',
  '1.75': 'leading-[1.75]',
  '2.0': 'leading-[2.0]',
};

const ALIGN_CLASS_MAP: Record<DraftTextAlign, string> = {
  left: 'text-left',
  center: 'text-center',
  justify: 'text-justify',
};

export function getDraftTitleFontClass(fontId: DraftFontId): string {
  return FONT_CLASS_MAP[fontId];
}

export function getDraftEditorClasses(style: DraftTypographyStyle): string {
  return [
    FONT_CLASS_MAP[style.fontId],
    SIZE_CLASS_MAP[style.fontSize],
    LEADING_CLASS_MAP[style.lineHeight],
    ALIGN_CLASS_MAP[style.textAlign],
    style.paragraphSpacing ? 'max-w-[65ch] mx-auto' : 'w-full',
  ].join(' ');
}

function stripParagraphPrefix(line: string): string {
  return line
    .replace(/^#{1,3}\s+/, '')
    .replace(/^>\s+/, '')
    .replace(/^[-*]\s+/, '')
    .replace(/^\d+\.\s+/, '');
}

export function applyParagraphFormat(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  action: ParagraphBlockAction
): { nextContent: string; nextCursorStart: number; nextCursorEnd: number } {
  if (action === 'break') {
    const before = content.slice(0, selectionStart);
    const after = content.slice(selectionEnd);
    const needsLeadingNewline = before.length > 0 && !before.endsWith('\n\n') ? '\n\n' : '';
    const insertion = `${needsLeadingNewline}***\n\n`;
    const nextContent = `${before}${insertion}${after}`;
    const pos = before.length + insertion.length;
    return { nextContent, nextCursorStart: pos, nextCursorEnd: pos };
  }

  const lineStart = content.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const rawLineEnd = content.indexOf('\n', selectionEnd);
  const lineEnd = rawLineEnd === -1 ? content.length : rawLineEnd;

  const block = content.slice(lineStart, lineEnd);
  const lines = block.split('\n');

  const formattedLines = lines.map((line, idx) => {
    const clean = stripParagraphPrefix(line);
    switch (action) {
      case 'body':
        return clean;
      case 'h1':
        return clean ? `# ${clean}` : '# ';
      case 'h2':
        return clean ? `## ${clean}` : '## ';
      case 'quote':
        return clean ? `> ${clean}` : '> ';
      case 'bullet':
        return clean ? `- ${clean}` : '- ';
      case 'numbered':
        return clean ? `${idx + 1}. ${clean}` : `${idx + 1}. `;
      default:
        return line;
    }
  });

  const replacement = formattedLines.join('\n');
  const nextContent = `${content.slice(0, lineStart)}${replacement}${content.slice(lineEnd)}`;
  return {
    nextContent,
    nextCursorStart: lineStart,
    nextCursorEnd: lineStart + replacement.length,
  };
}
