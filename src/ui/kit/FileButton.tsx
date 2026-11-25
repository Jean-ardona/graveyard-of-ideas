import { useRef } from 'react';
import Button from './Button';

interface FileButtonProps {
  label: string;
  accept: string;
  onFile: (file: File) => void;
}

/** A button that asks for one file. The native file control stays hidden behind it. */
export default function FileButton({ label, accept, onFile }: FileButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button onClick={() => input.current?.click()}>{label}</Button>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="kit-file-input"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file !== undefined) onFile(file);
        }}
      />
    </>
  );
}
