import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';

export type CustomMultiSelectOption = Record<string, any>;

interface CustomMultiSelectProps {
  /** The text box takes this id, so the field's `<label htmlFor>` names it. */
  id: string;
  /** The field's visible label, which names its list and its clear button. */
  label: string;
  items: CustomMultiSelectOption[];
  selected: CustomMultiSelectOption[];
  bindLabel?: string;
  groupBy?: string | null;
  placeholder?: string;
  onChange: (selected: CustomMultiSelectOption[]) => void;
}

/** Identity by `code`, then a `List` row's `id`, then the value itself. */
function sameOption(item: any, other: any): boolean {
  if (item && other && Object.hasOwn(item, 'code')) return item.code === other.code;
  if (item && other && Object.hasOwn(item, 'id')) return item.id === other.id;
  return item === other;
}

/** An item's label plus its group, so a search or a chip tells same-name terms apart. */
function fullLabel(item: CustomMultiSelectOption, bindLabel: string, groupBy: string | null) {
  const label: string = item[bindLabel] || '';
  const group = groupBy ? item[groupBy] : '';
  return group ? `${label} (${group})` : label;
}

/**
 * A multi-select filter (WAI-ARIA combobox with list autocomplete). Focus stays in the text box;
 * the arrow keys move the highlighted option.
 */
export function CustomMultiSelect({
  id,
  label,
  items,
  selected,
  bindLabel = 'label',
  groupBy = null,
  placeholder = 'Select items',
  onChange,
}: CustomMultiSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  // The option itself, not its position, so the highlight survives the list growing after a pick.
  const [highlighted, setHighlighted] = useState<CustomMultiSelectOption | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const baseId = useId();
  const listId = `${baseId}-list`;

  const getLabel = (item: CustomMultiSelectOption): string => item[bindLabel] || '';

  const filteredItems = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return items;
    // Only a typed year reaches the group, so a single digit does not list every phase.
    const searchGroup = /^\d{4}$/.test(term) ? groupBy : null;
    return items.filter((item) =>
      fullLabel(item, bindLabel, searchGroup).toLowerCase().includes(term),
    );
  }, [items, searchTerm, bindLabel, groupBy]);

  const groupedItems = useMemo(() => {
    if (!groupBy) {
      return [{ name: '', items: filteredItems }];
    }
    const groups = new Map<string, CustomMultiSelectOption[]>();
    for (const item of filteredItems) {
      const groupValue = item[groupBy] || '';
      if (!groups.has(groupValue)) groups.set(groupValue, []);
      groups.get(groupValue)!.push(item);
    }
    return Array.from(groups.entries()).map(([name, groupItems]) => ({ name, items: groupItems }));
  }, [filteredItems, groupBy]);

  const flatItems = useMemo(() => groupedItems.flatMap((group) => group.items), [groupedItems]);
  const current = isOpen ? flatItems.findIndex((item) => sameOption(item, highlighted)) : -1;
  const optionId = (index: number) => `${baseId}-option-${index}`;
  const activeId = current >= 0 ? optionId(current) : undefined;

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId, flatItems]);

  const isSelected = (item: CustomMultiSelectOption): boolean =>
    selected.some((entry) => sameOption(item, entry));

  function close(): void {
    setIsOpen(false);
    setSearchTerm('');
    setHighlighted(null);
  }

  function toggleItem(item: CustomMultiSelectOption): void {
    if (isSelected(item)) {
      onChange(selected.filter((entry) => !sameOption(item, entry)));
    } else {
      onChange([...selected, item]);
    }
    setSearchTerm('');
    setHighlighted(item);
  }

  /** The pressed chip or clear button goes away with its value, so focus moves to the text box. */
  function removeWith(next: CustomMultiSelectOption[]): (event: MouseEvent) => void {
    return (event) => {
      event.stopPropagation();
      onChange(next);
      inputRef.current?.focus();
    };
  }

  function onControlClick(event: MouseEvent): void {
    inputRef.current?.focus();
    const placingCaret = event.target === inputRef.current && searchTerm !== '';
    if (!isOpen) setIsOpen(true);
    else if (!placingCaret) close();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!isOpen) setIsOpen(true);
        else setHighlighted(flatItems[(current + 1) % flatItems.length] ?? null);
        break;
      case 'ArrowUp':
        if (!isOpen) return;
        event.preventDefault();
        setHighlighted(flatItems.at(current <= 0 ? -1 : current - 1) ?? null);
        break;
      case 'Enter':
        // Enter that confirms an IME composition is the input method's; Safari flags that Enter
        // only by keyCode 229.
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        if (!isOpen) setIsOpen(true);
        else if (current >= 0) toggleItem(flatItems[current]);
        break;
      case 'Escape':
        // A closed list leaves Escape to the panel around it.
        if (!isOpen) return;
        event.preventDefault();
        close();
        break;
    }
  }

  const count = flatItems.length;
  const countMessage = count === 0 ? 'No items found' : `${count} option${count === 1 ? '' : 's'}`;

  return (
    <div className={`custom-multi-select${isOpen ? ' custom-multi-select--open' : ''}`}>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a larger mouse target for the text box, which has its own keys */}
      <div
        className="custom-multi-select__control"
        onMouseDown={(event) => {
          if (event.target !== inputRef.current) event.preventDefault();
        }}
        onClick={onControlClick}
      >
        <div className="custom-multi-select__values">
          {selected.map((item, index) => (
            <div
              className="custom-multi-select__value"
              key={item['id'] ?? item['code'] ?? item['value'] ?? index}
            >
              <span className="custom-multi-select__value-label">{getLabel(item)}</span>
              {groupBy && item[groupBy] && (
                <span className="custom-multi-select__value-group">({item[groupBy]})</span>
              )}
              <button
                type="button"
                className="custom-multi-select__value-remove"
                onClick={removeWith(selected.filter((entry) => !sameOption(item, entry)))}
                aria-label={`Remove ${fullLabel(item, bindLabel, groupBy)}`}
              >
                ×
              </button>
            </div>
          ))}
          <input
            ref={inputRef}
            id={id}
            type="text"
            role="combobox"
            className="custom-multi-select__input"
            autoComplete="off"
            aria-autocomplete="list"
            aria-expanded={isOpen}
            aria-controls={listId}
            aria-activedescendant={activeId}
            placeholder={selected.length === 0 ? placeholder : undefined}
            value={searchTerm}
            onChange={(event) => {
              setSearchTerm(event.target.value);
              setHighlighted(null);
              setIsOpen(true);
            }}
            onKeyDown={onKeyDown}
            onBlur={close}
          />
        </div>

        {selected.length > 0 && (
          <button
            type="button"
            className="custom-multi-select__clear"
            onClick={removeWith([])}
            aria-label={`Clear all ${label} selections`}
          >
            ×
          </button>
        )}

        <span
          className={`custom-multi-select__arrow${isOpen ? ' custom-multi-select__arrow--up' : ''}`}
        >
          <svg
            width="10"
            height="6"
            viewBox="0 0 10 6"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M1 1L5 5L9 1"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </div>

      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- keeps focus in the text box while the list is pressed or scrolled */}
      <div
        className="custom-multi-select__dropdown"
        hidden={!isOpen}
        onMouseDown={(event) => event.preventDefault()}
      >
        <div
          id={listId}
          role="listbox"
          aria-multiselectable="true"
          aria-label={`${label} options`}
          // Chrome makes a scrolling box with nothing focusable inside a Tab stop of its own.
          tabIndex={-1}
          className="custom-multi-select__options"
        >
          {isOpen &&
            groupedItems.map((group) => {
              const heading = groupBy ? group.name : '';
              const headingId = `${baseId}-group-${String(group.name).replace(/[^\w-]/g, '_')}`;
              return (
                <div
                  key={group.name}
                  role={heading ? 'group' : undefined}
                  aria-labelledby={heading ? headingId : undefined}
                >
                  {heading && (
                    <div className="custom-multi-select__group-header" id={headingId}>
                      {heading}
                    </div>
                  )}
                  {group.items.map((item) => {
                    const index = flatItems.indexOf(item);
                    return (
                      // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus -- options never take focus; the text box handles their keys
                      <div
                        key={item['id'] ?? item['code'] ?? item['value'] ?? getLabel(item)}
                        id={optionId(index)}
                        className={`custom-multi-select__option${
                          isSelected(item) ? ' custom-multi-select__option--selected' : ''
                        }${index === current ? ' custom-multi-select__option--focused' : ''}`}
                        onClick={() => toggleItem(item)}
                        role="option"
                        aria-selected={isSelected(item)}
                      >
                        <span className="custom-multi-select__checkbox">
                          {isSelected(item) && (
                            <svg
                              width="12"
                              height="10"
                              viewBox="0 0 12 10"
                              fill="none"
                              xmlns="http://www.w3.org/2000/svg"
                            >
                              <path
                                d="M1 5L4.5 8.5L11 1.5"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          )}
                        </span>
                        <span className="custom-multi-select__option-label">{getLabel(item)}</span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
        </div>
        {count === 0 && (
          // The live region below says the same words.
          <div className="custom-multi-select__no-results" aria-hidden="true">
            No items found
          </div>
        )}
      </div>
      <span className="visually-hidden" aria-live="polite">
        {isOpen ? countMessage : ''}
      </span>
    </div>
  );
}
