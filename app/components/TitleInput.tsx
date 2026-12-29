'use client';

import { useState, type ComponentProps } from 'react';
import { titleSuggestions } from '@/lib/titleDictionary';

type Props = Pick<ComponentProps<'input'>, 'id' | 'className' | 'disabled' | 'maxLength' | 'aria-label'> & {
  value: string;
  onValueChange: (value: string) => void;
};

export default function TitleInput({ value, onValueChange, ...props }: Props) {
  const [open, setOpen] = useState(false);
  const suggestions = open && !props.disabled ? titleSuggestions(value) : [];

  return (
    <div
      className="w-full min-w-0"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={event => {
        if (event.key === 'Escape') setOpen(false);
      }}
    >
      <input
        {...props}
        autoComplete="off"
        value={value}
        onFocus={event => {
          setOpen(true);
          // 編集画面下部のツールバーに候補が隠れないようにする。
          const input = event.currentTarget;
          if (input.getBoundingClientRect().bottom > window.innerHeight * 0.6) {
            input.scrollIntoView({ block: 'center' });
          }
        }}
        onChange={event => {
          onValueChange(event.target.value);
          setOpen(true);
        }}
      />
      {suggestions.length > 0 && (
        <div role="group" aria-label="肩書きの候補" className="mt-2 flex flex-wrap gap-2">
          {suggestions.map(label => (
            <button
              key={label}
              type="button"
              className="rounded-full border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800 hover:bg-blue-100"
              onPointerDown={event => event.preventDefault()}
              onClick={() => {
                onValueChange(label);
                setOpen(false);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
