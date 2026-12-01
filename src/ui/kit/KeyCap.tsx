/** A small boxed key, as game menus show them ("[Esc] Back"). Decorative: the button or prompt carries the name. */
export default function KeyCap({ label }: { label: string }) {
  return (
    <kbd className="kit-key" aria-hidden="true">
      {label}
    </kbd>
  );
}
