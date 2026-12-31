import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

const ARROW_STEP: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

interface ChoiceGroupProps<T extends string> {
  label: string;
  /** The guided tour finds the group by this. */
  tourId: string;
  className: string;
  /** The chosen option also carries this name with `--on` after it. */
  optionClassName: string;
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (next: T) => void;
}

/**
 * A pick-one row of buttons. Arrows only move focus, unlike native radios: a choice here can clear
 * filters, so it waits for Space, Enter or a click.
 */
export function ChoiceGroup<T extends string>({
  label,
  tourId,
  className,
  optionClassName,
  options,
  value,
  onChange,
}: ChoiceGroupProps<T>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const [focused, setFocused] = useState<T | null>(null);
  // The Tab stop follows focus, or Tab from an earlier option would land on the chosen one.
  const tabStop = focused ?? value;

  function moveFocus(event: KeyboardEvent, from: number): void {
    const step = ARROW_STEP[event.key];
    if (!step || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    buttons.current[(from + step + options.length) % options.length]?.focus();
  }

  return (
    <div
      className={className}
      data-tour={tourId}
      role="radiogroup"
      aria-label={label}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null);
      }}
    >
      {options.map((option, index) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            ref={(button) => {
              buttons.current[index] = button;
            }}
            type="button"
            role="radio"
            className={on ? `${optionClassName} ${optionClassName}--on` : optionClassName}
            aria-checked={on}
            tabIndex={option.value === tabStop ? 0 : -1}
            onFocus={() => setFocused(option.value)}
            onKeyDown={(event) => moveFocus(event, index)}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
