import { useState } from 'react';
import { maxLengthOf } from '../domain';
import { appStore } from '../store/appStore';
import { COPY, errorMessage } from '../ui/copy';
import { Field } from '../ui/kit';
import { BOOK_BODY_STACK, BOOK_FONT_STACK } from './bookFonts';
import type { PageField } from './bookPageLayout';
import { PAGE_METRICS, PAGE_REFERENCE_WIDTH_PX } from './leafFaces';

export type FieldSpec = Pick<PageField, 'field' | 'label' | 'multiline'> & Partial<Pick<PageField, 'placeholder'>>;

interface FieldEditorProps {
  projectId: string;
  spec: FieldSpec;
  saved: string;
  /** Width of the page in CSS pixels; sizes are `PAGE_METRICS` times this. */
  pageWidth?: number;
}

/**
 * One text field, written straight on the paper: a heading in the title font and borderless text under it.
 * An empty field shows a faint hint and ruled lines (see `.book-field` in the stylesheet). Each change is
 * saved at once; text the domain rejects stays on screen but unsaved. Sizes follow `PAGE_METRICS`, so the
 * leaf textures draw the same page.
 */
export default function FieldEditor({ projectId, spec, saved, pageWidth = PAGE_REFERENCE_WIDTH_PX }: FieldEditorProps) {
  const [text, setText] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const id = `book-${projectId}-${spec.field}`;
  const m = PAGE_METRICS;
  const size = (value: number): string => `${value * pageWidth}px`;
  const rows = spec.multiline ? m.multilineRows : 1;
  const line = m.bodySize * m.bodyLineHeight;

  function change(value: string): void {
    setText(value);
    const result = appStore.getState().editProject(projectId, { [spec.field]: value });
    setError(result.ok ? null : result.error === 'invalid_description' ? COPY.book.descriptionEmpty : errorMessage(result.error));
  }

  return (
    <div style={{ marginBottom: size(m.fieldGap) }}>
      <label
        htmlFor={id}
        className="book-field-label"
        style={{
          display: 'block',
          marginBottom: size(m.labelGap),
          fontFamily: BOOK_FONT_STACK,
          fontSize: size(m.labelSize),
          lineHeight: m.labelLineHeight,
        }}
      >
        {spec.label}
      </label>
      <Field
        id={id}
        value={text}
        maxLength={maxLengthOf(spec.field)}
        multiline={spec.multiline}
        rows={spec.multiline ? rows : undefined}
        placeholder={spec.placeholder}
        onValueChange={change}
        className="book-field"
        style={{
          width: '100%',
          height: size(rows * line + 2 * m.fieldPaddingY),
          boxSizing: 'border-box',
          padding: `${size(m.fieldPaddingY)} ${size(m.fieldPaddingX)}`,
          fontFamily: BOOK_BODY_STACK,
          fontSize: size(m.bodySize),
          lineHeight: m.bodyLineHeight,
          backgroundPositionY: size(m.fieldPaddingY),
        }}
      />
      {error !== null && (
        <div role="alert" className="book-field-error" style={{ fontSize: size(m.captionSize) }}>
          {error}
        </div>
      )}
    </div>
  );
}
