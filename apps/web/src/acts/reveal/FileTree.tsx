// File tree with Organ badges (lab Req 12.5); arrow keys move, Enter/Space opens.
import { useRef } from 'react';
import type { GeneratedFile } from '@djr/shared';
import { ORGAN_COLOURS, ORGAN_GLYPH } from '@/scenes/characters/organs';

export function FileTree({
  files,
  selected,
  onSelect,
}: {
  files: readonly GeneratedFile[];
  selected: string | null;
  onSelect: (path: string) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  return (
    <ul
      ref={list}
      className="file-tree"
      role="listbox"
      aria-label="Files"
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        const items = [...(list.current?.querySelectorAll<HTMLLIElement>('[role=option]') ?? [])];
        const i = items.indexOf(document.activeElement as HTMLLIElement);
        items[
          Math.min(items.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))
        ]?.focus();
        e.preventDefault();
      }}
    >
      {sorted.map((f) => (
        <li
          key={f.path}
          role="option"
          tabIndex={0}
          aria-selected={f.path === selected}
          className={
            f.path === selected ? 'file-tree__item file-tree__item--on' : 'file-tree__item'
          }
          onClick={() => onSelect(f.path)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelect(f.path);
            }
          }}
        >
          <span
            className="file-tree__badge"
            style={{ background: ORGAN_COLOURS[f.primaryOrgan] }}
            title={f.primaryOrgan}
          >
            {ORGAN_GLYPH[f.primaryOrgan]}
          </span>
          {f.path}
        </li>
      ))}
    </ul>
  );
}
