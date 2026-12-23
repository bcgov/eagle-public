import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';
import {
  anchorOf,
  closeOnOutside,
  placeAt,
  POPOVER_CHILD_ATTR,
  type Anchor,
} from 'app/components/display-grid/fixed-layer';
import { dayOfUrlValue, parseIsoDate } from './filter-object';
import './date-picker.css';

const DATE_FORMAT = 'YYYY-MM-DD';

/** Wide enough for seven 36px days and the month and year selects. */
const CALENDAR_WIDTH = 284;
const CALENDAR_HEIGHT = 340;

interface DatePickerProps {
  /** Ties the input to its visible `<label htmlFor>`, which is its name. */
  id: string;
  /** The field's visible label; the buttons read "Choose <label>" and "Clear <label>". */
  label: string;
  /** yyyy-mm-dd, or empty. */
  value: string;
  minDate?: Date | null;
  maxDate?: Date | null;
  /** A complete date or an empty field; anything part-typed or wrong is held back. */
  onChange: (value: string) => void;
  'aria-describedby'?: string;
}

/** The calendar works in local days; the field holds the day's digits, with no time zone. */
function toLocalDay(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
}

function fromLocalDay(day: Date): string {
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** A bound as the day its UTC date names, which is how the filter code reads it. */
function boundDay(date: Date | null | undefined): Date | undefined {
  return date ? toLocalDay(date.toISOString().slice(0, 10)) : undefined;
}

/** The month to open on. One wholly outside the bounds has no day to focus, so the bound's wins. */
function monthWithin(month: Date, minDay: Date | undefined, maxDay: Date | undefined): Date {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  if (maxDay && first > maxDay) return maxDay;
  if (minDay && last < minDay) return minDay;
  return month;
}

/**
 * A date field that takes typing and a calendar at once. A click opens the calendar and leaves the
 * caret in the field; the calendar button opens it with focus on the days, for the keyboard.
 */
export function DatePicker({
  id,
  label,
  value,
  minDate,
  maxDate,
  onChange,
  'aria-describedby': describedBy,
}: DatePickerProps) {
  const formatId = useId();
  const errorId = `${formatId}-error`;
  const fieldRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const calendarRef = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(value);
  const [touched, setTouched] = useState(false);
  const [calendar, setCalendar] = useState<{ anchor: Anchor; focusDays: boolean } | null>(null);
  const [month, setMonth] = useState(() =>
    toLocalDay(dayOfUrlValue(value) ?? fromLocalDay(new Date())),
  );

  const parsed = parseIsoDate(text);
  const minDay = boundDay(minDate);
  const maxDay = boundDay(maxDate);
  // By default the calendar stops at the end of this year, short of a later `minDate`.
  const yearEnd = new Date(new Date().getFullYear(), 11, 31);
  const endMonth = minDay && minDay > yearEnd ? minDay : yearEnd;

  /* A value changed from outside (a chip dropped, Clear all) wins over the text. The field's own
     change can come back late, so it must not undo newer typing. */
  const [lastValue, setLastValue] = useState(value);
  const [sent, setSent] = useState<string | null>(null);
  if (value !== lastValue) {
    setLastValue(value);
    setSent(null);
    if (value !== sent || parsed === value) {
      setText(value);
      setTouched(false);
      const day = dayOfUrlValue(value);
      if (day) setMonth(toLocalDay(day));
    }
  }

  // Mid-typing is not an error yet: it shows once the field is left or all eight digits are in.
  const wrong = text.trim() !== '' && !parsed && (touched || text.replace(/\D/g, '').length >= 8);
  const open = calendar !== null;

  useEffect(() => {
    if (!open) return;
    return closeOnOutside(
      (target) =>
        Boolean(calendarRef.current?.contains(target) || fieldRef.current?.contains(target)),
      () => setCalendar(null),
    );
  }, [open]);

  function openCalendar(focusDays: boolean): void {
    if (!fieldRef.current) return;
    setMonth(monthWithin(parsed ? toLocalDay(parsed) : month, minDay, maxDay));
    setCalendar({ anchor: anchorOf(fieldRef.current, CALENDAR_WIDTH), focusDays });
  }

  function closeCalendar(focus?: 'input'): void {
    setCalendar(null);
    if (focus === 'input') inputRef.current?.focus();
  }

  function send(next: string): void {
    setSent(next);
    onChange(next);
  }

  function onType(next: string): void {
    setText(next);
    setTouched(false);
    const iso = parseIsoDate(next);
    if (next.trim() === '') send('');
    else if (iso) {
      send(iso);
      setMonth(toLocalDay(iso));
    }
  }

  /* Escape, or Tab off either end, closes the calendar alone and goes back to the field. Neither
     may bubble: a popover around the field would act on the key too. */
  function onCalendarKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closeCalendar('input');
    } else if (event.key === 'Tab') {
      const from = event.target as Node;
      const ahead = event.shiftKey
        ? Node.DOCUMENT_POSITION_PRECEDING
        : Node.DOCUMENT_POSITION_FOLLOWING;
      const controls = event.currentTarget.querySelectorAll<HTMLElement>(
        'button:enabled, select:enabled',
      );
      if ([...controls].some((c) => c.tabIndex >= 0 && from.compareDocumentPosition(c) & ahead))
        return;
      event.preventDefault();
      event.stopPropagation();
      closeCalendar('input');
    }
  }

  const described = [formatId, wrong && errorId, describedBy].filter(Boolean).join(' ');

  return (
    <div className="date-picker-container">
      {/* The placeholder shows the format but leaves once typing starts, so it is described too. */}
      <span id={formatId} className="visually-hidden">
        {DATE_FORMAT}
      </span>
      <div
        className="date-input-wrapper"
        ref={fieldRef}
        // Blur from the input or either button: focus leaving field and calendar closes it.
        onBlur={(event) => {
          const next = event.relatedTarget as Node | null;
          if (next && (calendarRef.current?.contains(next) || fieldRef.current?.contains(next)))
            return;
          if (open) closeCalendar();
        }}
      >
        <input
          ref={inputRef}
          id={id}
          className="date-input"
          type="text"
          autoComplete="off"
          placeholder={DATE_FORMAT}
          value={text}
          aria-describedby={described}
          aria-invalid={wrong || undefined}
          onChange={(event) => onType(event.target.value)}
          onClick={(event) => {
            if (event.detail > 0 && !open) openCalendar(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && open) {
              event.stopPropagation();
              closeCalendar();
            }
          }}
          onBlur={() => setTouched(true)}
        />
        {text && (
          <button
            className="icon-btn"
            onClick={() => {
              closeCalendar();
              onType('');
              inputRef.current?.focus();
            }}
            type="button"
            title={`Clear ${label}`}
            aria-label={`Clear ${label}`}
          >
            <span className="material-icons" aria-hidden="true">
              close
            </span>
          </button>
        )}
        <button
          className="icon-btn"
          type="button"
          title={`Choose ${label}`}
          aria-label={`Choose ${label}`}
          aria-haspopup="dialog"
          aria-expanded={open}
          // Opened by a click on the field, the calendar takes focus from here rather than closing.
          onClick={() => (calendar?.focusDays ? closeCalendar() : openCalendar(true))}
        >
          <span className="material-icons" aria-hidden="true">
            event
          </span>
        </button>
      </div>
      {wrong && (
        <span id={errorId} role="alert" className="date-picker-error">
          Use {DATE_FORMAT}, for example 2025-06-01
        </span>
      )}
      {calendar &&
        createPortal(
          <div className="display-grid__overlay">
            {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the keydown only catches Escape and Tab off the calendar's ends, to hand focus back to the field */}
            <div
              ref={calendarRef}
              className="date-picker-calendar"
              role="dialog"
              aria-label={`Choose ${label}`}
              // A click on a part that takes no focus, such as a weekday heading, lands here.
              tabIndex={-1}
              {...{ [POPOVER_CHILD_ATTR]: '' }}
              style={placeAt(calendar.anchor, CALENDAR_WIDTH, {
                minBelow: CALENDAR_HEIGHT,
                maxHeight: CALENDAR_HEIGHT,
                // On a screen too short for it, the calendar fits the room and its days scroll.
                minHeight: 0,
              })}
              onKeyDown={onCalendarKeyDown}
            >
              <DayPicker
                key={String(calendar.focusDays)}
                mode="single"
                required
                captionLayout="dropdown"
                // eslint-disable-next-line jsx-a11y/no-autofocus -- only when the calendar button opened it, so focus lands on the days just shown
                autoFocus={calendar.focusDays}
                selected={parsed ? toLocalDay(parsed) : undefined}
                month={month}
                onMonthChange={setMonth}
                endMonth={endMonth}
                disabled={[
                  ...(minDay ? [{ before: minDay }] : []),
                  ...(maxDay ? [{ after: maxDay }] : []),
                ]}
                onSelect={(day) => {
                  const iso = fromLocalDay(day);
                  setText(iso);
                  send(iso);
                  closeCalendar('input');
                }}
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
