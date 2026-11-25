import { useState } from 'react';
import { maxLengthOf } from '../domain';
import { appStore } from '../store/appStore';
import { COPY, errorMessage } from '../ui/copy';
import { Field } from '../ui/kit';
import { BOOK_BODY_STACK } from './bookFonts';
import { BOOK_LOOK } from './bookLook';
import type { PageField } from './bookPageLayout';
import { PAGE_METRICS, PAGE_REFERENCE_WIDTH_PX } from './leafFaces';

export type FieldSpec = Pick<PageField, 'field' | 'label' | 'multiline'>;

interface FieldEditorProps {
  projectId: string;
  spec: FieldSpec;
  saved: string;
  /** Width of the page in CSS pixels; sizes are `PAGE_METRICS` times this. */
  pageWidth?: number;
}

/** One text field. Each change is saved at once; text the domain rejects stays on screen but unsaved. */
export default function FieldEditor({ projectId, spec, saved, pageWidth = PAGE_REFERENCE_WIDTH_PX }: FieldEditorProps) {
  const [text, setText] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const id = `book-${projectId}-${spec.field}`;
  const m = PAGE_METRICS;
  const size = (value: number): string => `${value * pageWidth}px`;

  function change(value: string): void {
    setText(value);
    const result = appStore.getState().editProject(projectId, { [spec.field]: value });
    setError(result.ok ? null : result.error === 'invalid_description' ? COPY.book.descriptionEmpty : errorMessage(result.error));
  }

  return (
    <div style={{ marginBottom: size(m.fieldGap) }}>
      <label htmlFor={id} style={{ display: 'block', marginBottom: size(m.labelGap) }}>
        {spec.label}
      </label>
      <Field
        id={id}
        value={text}
        maxLength={maxLengthOf(spec.field)}
        multiline={spec.multiline}
        rows={spec.multiline ? m.multilineRows : undefined}
        onValueChange={change}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          padding: `${size(m.fieldPaddingY)} ${size(m.fieldPaddingX)}`,
          background: BOOK_LOOK.fieldFill,
          color: BOOK_LOOK.leafInk,
          border: `${size(m.fieldBorder)} solid ${BOOK_LOOK.fieldBorder}`,
          borderRadius: size(m.fieldRadius),
          fontFamily: BOOK_BODY_STACK,
          fontSize: size(m.bodySize),
        }}
      />
      {error !== null && (
        <div role="alert" style={{ fontSize: '14px', marginTop: '4px' }}>
          {error}
        </div>
      )}
    </div>
  );
}
