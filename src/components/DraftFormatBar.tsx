import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  Heading1,
  Heading2,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
} from 'lucide-react';
import {
  DRAFT_FONT_OPTIONS,
  DRAFT_FONT_SIZES,
  type DraftFontId,
  type DraftFontSize,
  type DraftLineHeight,
  type DraftTextAlign,
  type DraftTypographyStyle,
  type ParagraphBlockAction,
} from '../lib/draftFormatting';

interface DraftFormatBarProps {
  styleState: DraftTypographyStyle;
  onChangeStyle: (patch: Partial<DraftTypographyStyle>) => void;
  onFormatParagraph?: (action: ParagraphBlockAction) => void;
  allowParagraphEdits?: boolean;
}

export function DraftFormatBar({
  styleState,
  onChangeStyle,
  onFormatParagraph,
  allowParagraphEdits = true,
}: DraftFormatBarProps) {
  return (
    <div className="px-6 py-2.5 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#0E1219] flex flex-wrap items-center justify-between gap-3">
      {/* Font Family, Size & Line Spacing */}
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="draft-font-select">
          Draft font
        </label>
        <select
          id="draft-font-select"
          value={styleState.fontId}
          onChange={(e) => onChangeStyle({ fontId: e.target.value as DraftFontId })}
          className="px-2.5 py-1 text-xs rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#131720] text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
          title="Draft font family"
        >
          {DRAFT_FONT_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>

        <label className="sr-only" htmlFor="draft-size-select">
          Font size
        </label>
        <select
          id="draft-size-select"
          value={styleState.fontSize}
          onChange={(e) =>
            onChangeStyle({ fontSize: Number(e.target.value) as DraftFontSize })
          }
          className="px-2 py-1 text-xs font-mono rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#131720] text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
          title="Font size"
        >
          {DRAFT_FONT_SIZES.map((sz) => (
            <option key={sz} value={sz}>
              {sz}px
            </option>
          ))}
        </select>

        <label className="sr-only" htmlFor="draft-leading-select">
          Line spacing
        </label>
        <select
          id="draft-leading-select"
          value={styleState.lineHeight}
          onChange={(e) =>
            onChangeStyle({ lineHeight: e.target.value as DraftLineHeight })
          }
          className="px-2 py-1 text-xs font-mono rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#131720] text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
          title="Line spacing"
        >
          <option value="1.5">1.5x Spacing</option>
          <option value="1.75">1.75x Spacing</option>
          <option value="2.0">2.0x Double</option>
        </select>

        {/* Alignment controls */}
        <div className="flex items-center border border-zinc-200 dark:border-zinc-700 rounded-md bg-white dark:bg-[#131720] p-0.5">
          {(
            [
              { key: 'left', icon: AlignLeft, label: 'Align left' },
              { key: 'center', icon: AlignCenter, label: 'Align center' },
              { key: 'justify', icon: AlignJustify, label: 'Justify paragraph' },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = styleState.textAlign === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onChangeStyle({ textAlign: item.key as DraftTextAlign })}
                title={item.label}
                aria-label={item.label}
                className={`p-1 rounded transition-colors ${
                  active
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onChangeStyle({ paragraphSpacing: !styleState.paragraphSpacing })}
          title="Toggle narrow book measure (65ch)"
          className={`px-2 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
            styleState.paragraphSpacing
              ? 'border-blue-600/60 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
              : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#131720] text-zinc-600 dark:text-zinc-400'
          }`}
        >
          Book Measure
        </button>
      </div>

      {/* Paragraph Block Formatting for Selected Text / Active Line */}
      {allowParagraphEdits && onFormatParagraph && (
        <div className="flex flex-wrap items-center gap-1 border border-zinc-200 dark:border-zinc-700 rounded-md bg-white dark:bg-[#131720] p-0.5">
          <button
            type="button"
            onClick={() => onFormatParagraph('body')}
            title="Body paragraph"
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <Pilcrow className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Body</span>
          </button>
          <button
            type="button"
            onClick={() => onFormatParagraph('h1')}
            title="Heading 1"
            aria-label="Heading 1"
            className="p-1 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <Heading1 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onFormatParagraph('h2')}
            title="Heading 2"
            aria-label="Heading 2"
            className="p-1 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <Heading2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onFormatParagraph('quote')}
            title="Blockquote"
            aria-label="Blockquote"
            className="p-1 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <Quote className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onFormatParagraph('bullet')}
            title="Bulleted list"
            aria-label="Bulleted list"
            className="p-1 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onFormatParagraph('numbered')}
            title="Numbered list"
            aria-label="Numbered list"
            className="p-1 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onFormatParagraph('break')}
            title="Insert scene break (***)"
            aria-label="Insert scene break"
            className="p-1 rounded text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
