import type { CSSProperties } from 'react';

interface FieldProps {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  multiline?: boolean;
  rows?: number;
  maxLength?: number;
  placeholder?: string;
  /** Added to `kit-field`, for a look of its own (for example the book pages). */
  className?: string;
  style?: CSSProperties;
}

/** Single or multi line text field with the parchment look. */
export default function Field({ multiline = false, rows, onValueChange, className, ...rest }: FieldProps) {
  const classes = className ? `kit-field ${className}` : 'kit-field';
  if (multiline) {
    return <textarea {...rest} rows={rows} className={classes} onChange={(event) => onValueChange(event.target.value)} />;
  }
  return <input {...rest} type="text" className={classes} onChange={(event) => onValueChange(event.target.value)} />;
}
