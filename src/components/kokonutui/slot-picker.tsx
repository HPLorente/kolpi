/**
 * Adapted from Kokonut UI Slot Picker (@kokonutui/slot-picker v2.0.0)
 * by @dorianbaffier (MIT) — https://kokonutui.com/docs/inputs/slot-picker
 *
 * Customized for Kolpi Pickleball Club hourly court bookings (8:00 AM – 11:00 PM).
 */

import { ArrowRight, ChevronLeft, ChevronRight, Clock, Globe } from "lucide-react";
import {
  AnimatePresence,
  motion,
  type Transition,
  useReducedMotion,
} from "motion/react";
import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type BusyBlock,
  countAvailableHours,
  findNearestStart,
  formatDurationHours,
  formatPhp,
  getValidStartTimes,
  SLOT_STEP_MINUTES,
  type SlotDay,
  type Span,
} from "@/lib/booking";
import { cn } from "@/lib/utils";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
/** Height of one minute on the day rail, in px (36px per hour for 8am–11pm). */
const PX = 0.6;
const HATCH =
  "repeating-linear-gradient(135deg, currentColor 0 1px, transparent 1px 6px)";

export type { SlotDay, Span };

export interface SelectedSlot {
  date: string;
  start: number;
  minutes: number;
}

export interface SlotPickerProps {
  court?: {
    name: string;
    subtitle?: string;
    badge?: string;
  };
  days: SlotDay[];
  /** Hourly durations offered, in minutes (e.g. [60, 120, 180, 240]). */
  durations?: number[];
  /** Snap granularity in minutes (defaults to 60 for strict hourly slots). */
  stepMinutes?: number;
  /** Active hourly rate in Php used to preview the slot total. */
  ratePerHour?: number;
  /** Club time zone label shown under the rail. */
  timezone?: string;
  /** Optional controlled active date (YYYY-MM-DD). */
  selectedDate?: string;
  onDateChange?: (date: string) => void;
  /** Fires whenever the user places, drags, resizes, or clears a slot. */
  onSelectSlot?: (slot: SelectedSlot | null) => void;
  /** Fires when the user clicks the Confirm / Book button for the selected slot. */
  onBook?: (slot: SelectedSlot) => void;
  confirmLabel?: string;
  className?: string;
}

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const parseIso = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const longDate = (iso: string) => {
  const date = parseIso(iso);
  return `${WEEKDAY[date.getUTCDay()]}, ${MONTH[date.getUTCMonth()]} ${date.getUTCDate()}`;
};

const clock = (minutes: number, suffix = true) => {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  const hours = Math.floor(wrapped / 60);
  const mins = wrapped % 60;
  const twelve = hours % 12 || 12;
  const time = mins
    ? `${twelve}:${String(mins).padStart(2, "0")}`
    : `${twelve}`;
  return suffix ? `${time}${hours >= 12 ? "pm" : "am"}` : time;
};

/** "2 – 4pm" when both ends share am/pm; "11am – 1pm" when crossing noon. */
const range = (start: number, minutes: number) => {
  const end = start + minutes;
  const samePeriod = start < 720 === end < 720;
  return `${clock(start, !samePeriod)} – ${clock(end)}`;
};

function DayStrip({
  days,
  active,
  minutes,
  stepMinutes,
  onPick,
  spring,
  layoutId,
}: {
  days: SlotDay[];
  active: number;
  minutes: number;
  stepMinutes: number;
  onPick: (index: number) => void;
  spring: Transition;
  layoutId: string;
}) {
  const PAGE_SIZE = 7;
  const totalPages = Math.max(1, Math.ceil(days.length / PAGE_SIZE));
  const currentPage = Math.min(totalPages - 1, Math.floor(active / PAGE_SIZE));
  const pageStart = currentPage * PAGE_SIZE;
  const visibleDays = days.slice(pageStart, pageStart + PAGE_SIZE);

  const jumpToPage = (nextPage: number) => {
    const clamped = Math.max(0, Math.min(totalPages - 1, nextPage));
    const startIdx = clamped * PAGE_SIZE;
    const slice = days.slice(startIdx, startIdx + PAGE_SIZE);
    const firstOpenOffset = slice.findIndex(
      (d) => getValidStartTimes(d, minutes, stepMinutes).length > 0,
    );
    onPick(startIdx + (firstOpenOffset >= 0 ? firstOpenOffset : 0));
  };

  const firstVisible = visibleDays[0];
  const lastVisible = visibleDays[visibleDays.length - 1];

  return (
    <div className="mt-4">
      {totalPages > 1 && firstVisible && lastVisible && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={currentPage === 0}
            onClick={() => jumpToPage(currentPage - 1)}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="size-3.5" />
            Prev
          </button>
          <span className="text-[11px] font-semibold text-slate-500">
            Week {currentPage + 1} of {totalPages} ·{" "}
            {longDate(firstVisible.date).split(", ")[1]} –{" "}
            {longDate(lastVisible.date).split(", ")[1]}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages - 1}
            onClick={() => jumpToPage(currentPage + 1)}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
            <ChevronRight className="size-3.5" />
          </button>
        </div>
      )}

      <div
        className="grid gap-1"
        style={{
          gridTemplateColumns: `repeat(${visibleDays.length}, minmax(0, 1fr))`,
        }}
      >
        {visibleDays.map((d, offset) => {
          const i = pageStart + offset;
          const date = parseIso(d.date);
          const full = getValidStartTimes(d, minutes, stepMinutes).length === 0;
          const openHours = countAvailableHours(d);
          return (
            <button
              aria-label={`${longDate(d.date)}, ${full ? "no slots available" : `${openHours} hours free`}`}
              aria-pressed={i === active}
              className={cn(
                "relative flex flex-col items-center rounded-2xl px-1 py-2 outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed",
                i !== active && !full && "hover:bg-slate-50",
              )}
              disabled={full}
              key={d.date}
              onClick={() => onPick(i)}
              type="button"
            >
              {i === active && (
                <motion.span
                  className="absolute inset-0 rounded-2xl border-2 border-emerald-600 bg-emerald-50/60"
                  layoutId={layoutId}
                  transition={spring}
                />
              )}
              <span className="relative z-10 text-[11px] font-medium text-slate-500">
                {WEEKDAY[date.getUTCDay()]}
              </span>
              <span
                className={cn(
                  "relative z-10 text-base font-bold tabular-nums leading-tight sm:text-lg",
                  full ? "text-slate-300" : "text-slate-900",
                )}
              >
                {date.getUTCDate()}
              </span>
              <span
                className={cn(
                  "relative z-10 text-[10px] font-semibold tabular-nums leading-[14px]",
                  full ? "text-slate-400" : "text-emerald-700",
                )}
              >
                {full ? "Full" : `${openHours}h`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A booked court slot, club block (Open Play/Maintenance), or past hours on the rail. */
function Blocked({
  span,
  from,
  label,
  kind = "booked",
}: {
  span: Span;
  from: number;
  label?: string;
  kind?: "booked" | "past" | "block";
}) {
  const height = (span[1] - span[0]) * PX;
  const isBooked = kind === "booked";
  const isBlock = kind === "block";
  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-x-0 overflow-hidden",
        isBlock
          ? "rounded-lg border border-indigo-200/90 bg-indigo-50/90 text-indigo-200/80"
          : isBooked
            ? "rounded-lg border border-amber-200/90 bg-amber-50/90 text-amber-200/80"
            : "rounded-lg border border-slate-200/70 bg-slate-100/80 text-slate-200",
      )}
      style={{
        top: (span[0] - from) * PX + 1,
        height: Math.max(0, height - 2),
        backgroundImage: HATCH,
      }}
    >
      {label && height >= 22 && (
        <span
          className={cn(
            "absolute top-1.5 left-2 rounded px-1.5 py-0.5 text-[10px] font-semibold leading-3",
            isBlock
              ? "bg-indigo-100/95 text-indigo-800"
              : isBooked
                ? "bg-amber-100/95 text-amber-800"
                : "bg-slate-200/80 text-slate-500",
          )}
        >
          {label}
        </span>
      )}
    </div>
  );
}

function ConfirmBar({
  day,
  start,
  minutes,
  ratePerHour,
  confirmLabel,
  onConfirm,
  fade,
}: {
  day: SlotDay | undefined;
  start: number | null;
  minutes: number;
  ratePerHour?: number;
  confirmLabel: string;
  onConfirm: () => void;
  fade: Transition;
}) {
  const totalAmount =
    ratePerHour !== undefined ? (minutes / 60) * ratePerHour : null;

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
      <div className="relative min-h-10 min-w-0 flex-1 overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.div
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col justify-center leading-tight"
            exit={{ opacity: 0, y: -8 }}
            initial={{ opacity: 0, y: 8 }}
            key={start === null ? "none" : `${day?.date}-${start}-${minutes}`}
            transition={fade}
          >
            {start === null || !day ? (
              <p className="py-2 text-xs text-slate-500">
                Tap an open hour slot on the rail, then drag to move.
              </p>
            ) : (
              <>
                <p className="truncate text-sm font-semibold text-slate-900 tabular-nums">
                  {longDate(day.date)} · {range(start, minutes)}
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-500 tabular-nums">
                  {formatDurationHours(minutes)}
                  {totalAmount !== null ? ` · ${formatPhp(totalAmount)}` : ""}
                </p>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      <button
        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white shadow-sm outline-none transition hover:bg-emerald-800 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
        disabled={start === null}
        onClick={onConfirm}
        type="button"
      >
        <span>{confirmLabel}</span>
        <ArrowRight aria-hidden className="size-4" />
      </button>
    </div>
  );
}

/**
 * Interactive hourly day-rail slot picker adapted from Kokonut UI.
 * Click any free hour to place a booking; drag it vertically to reposition
 * while hopping cleanly over booked blocks. Change the duration (1–4 hrs)
 * and it grows in place or moves to the closest gap that fits.
 */
export default function SlotPicker({
  court = {
    name: "Court 1",
    subtitle: "8:00 AM – 11:00 PM · Hourly Slots",
  },
  days,
  durations = [60, 120, 180, 240],
  stepMinutes = SLOT_STEP_MINUTES,
  ratePerHour,
  timezone = "Philippine Standard Time (UTC+8)",
  selectedDate,
  onDateChange,
  onSelectSlot,
  onBook,
  confirmLabel = "Review & Book",
  className,
}: SlotPickerProps) {
  const defaultDuration = durations[0] ?? 60;
  const [minutes, setMinutes] = useState(defaultDuration);
  const [internalDayIndex, setInternalDayIndex] = useState(() => {
    const firstAvailable = days.findIndex(
      (d) => getValidStartTimes(d, defaultDuration, stepMinutes).length > 0,
    );
    return firstAvailable >= 0 ? firstAvailable : 0;
  });
  const [start, setStart] = useState<number | null>(null);
  const [ghost, setGhost] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const railRef = useRef<HTMLDivElement>(null);
  const slotButtonRef = useRef<HTMLButtonElement>(null);
  const layoutScope = useId();
  const grabRef = useRef(0);
  const reduceMotion = Boolean(useReducedMotion());

  const dayIndex = useMemo(() => {
    if (selectedDate) {
      const idx = days.findIndex((d) => d.date === selectedDate);
      if (idx >= 0) return idx;
    }
    return Math.min(internalDayIndex, Math.max(0, days.length - 1));
  }, [days, internalDayIndex, selectedDate]);

  const day = days[dayIndex];
  const starts = useMemo(
    () => (day ? getValidStartTimes(day, minutes, stepMinutes) : []),
    [day, minutes, stepMinutes],
  );

  // If the current selected slot becomes unavailable (e.g., booked or court switched), clear it.
  useEffect(() => {
    if (start !== null && !starts.includes(start)) {
      setStart(null);
      onSelectSlot?.(null);
    }
  }, [start, starts, onSelectSlot]);

  const from =
    days.length > 0 ? Math.min(...days.map((d) => d.open[0])) : 8 * 60;
  const to =
    days.length > 0 ? Math.max(...days.map((d) => d.open[1])) : 23 * 60;

  const hours: number[] = [];
  for (let t = Math.ceil(from / 60) * 60; t <= to; t += 60) {
    hours.push(t);
  }

  const spring: Transition = reduceMotion
    ? { duration: 0 }
    : { type: "spring", duration: 0.32, bounce: 0 };
  const fade: Transition = { duration: reduceMotion ? 0 : 0.18, ease: EASE_OUT };

  const minuteAt = (event: PointerEvent) => {
    const rect = railRef.current?.getBoundingClientRect();
    return rect ? from + (event.clientY - rect.top) / PX : from;
  };

  const place = (next: number | null, nextMinutes: number = minutes) => {
    setStart(next);
    if (next !== null && day) {
      onSelectSlot?.({ date: day.date, start: next, minutes: nextMinutes });
    } else {
      onSelectSlot?.(null);
    }
  };

  const snappedTargetForClick = (atMinutes: number) =>
    Math.floor(atMinutes / stepMinutes) * stepMinutes;

  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || starts.length === 0) {
      return;
    }
    const at = minuteAt(event);
    const onBlock = start !== null && at >= start && at <= start + minutes;

    if (onBlock && start !== null) {
      grabRef.current = at - start;
    } else {
      const placed = findNearestStart(starts, snappedTargetForClick(at));
      place(placed);
      grabRef.current = placed !== null ? at - placed : minutes / 2;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    setGhost(null);
  };

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    if (starts.length === 0) {
      setGhost(null);
      return;
    }
    const at = minuteAt(event);
    if (dragging) {
      const next = findNearestStart(starts, at - grabRef.current);
      if (next !== start) {
        place(next);
      }
      return;
    }
    const over = start !== null && at >= start && at <= start + minutes;
    setGhost(
      event.pointerType === "mouse" && !over
        ? findNearestStart(starts, snappedTargetForClick(at))
        : null,
    );
  };

  const onKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (start === null) {
      return;
    }
    const index = starts.indexOf(start);
    const moves: Record<string, number | undefined> = {
      ArrowUp: starts[Math.max(0, index - 1)],
      ArrowDown: starts[Math.min(starts.length - 1, index + 1)],
      Home: starts[0],
      End: starts.at(-1),
    };
    if (event.key in moves) {
      event.preventDefault();
      place(moves[event.key] ?? start);
    }
  };

  const pickMinutes = (next: number) => {
    setMinutes(next);
    if (day && start !== null) {
      const fits = getValidStartTimes(day, next, stepMinutes);
      place(fits.includes(start) ? start : findNearestStart(fits, start), next);
    }
  };

  const placeFirst = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail !== 0 || starts.length === 0) {
      return;
    }
    place(starts[0]);
    requestAnimationFrame(() => slotButtonRef.current?.focus());
  };

  const pickDay = (index: number) => {
    setInternalDayIndex(index);
    const targetDay = days[index];
    if (targetDay) {
      onDateChange?.(targetDay.date);
    }
    place(null);
  };

  const busyBlocksToRender: BusyBlock[] = useMemo(() => {
    if (!day) return [];
    if (day.busyBlocks && day.busyBlocks.length > 0) {
      return day.busyBlocks;
    }
    return day.busy.map((span) => ({
      span,
      label: "Booked",
      kind: "booked" as const,
    }));
  }, [day]);

  const slotPricePreview =
    ratePerHour !== undefined ? formatPhp((minutes / 60) * ratePerHour) : null;

  return (
    <div
      className={cn(
        "w-full rounded-3xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5",
        className,
      )}
    >
      {/* Court header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <Clock className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-bold text-slate-900">
              {court.name}
            </p>
            {court.subtitle && (
              <p className="truncate text-xs text-slate-500">
                {court.subtitle}
              </p>
            )}
          </div>
        </div>
        {ratePerHour !== undefined && (
          <span className="shrink-0 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
            {formatPhp(ratePerHour)}/hr
          </span>
        )}
      </div>

      {/* Hourly duration selector */}
      <div
        className="mt-4 flex rounded-full bg-slate-100 p-1"
        role="group"
        aria-label="Booking duration"
      >
        {durations.map((d) => (
          <button
            aria-pressed={d === minutes}
            className={cn(
              "relative z-10 h-8 flex-1 rounded-full text-xs font-semibold tabular-nums outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-emerald-500",
              d === minutes
                ? "text-emerald-900"
                : "text-slate-500 hover:text-slate-800",
            )}
            key={d}
            onClick={() => pickMinutes(d)}
            type="button"
          >
            {d === minutes && (
              <motion.span
                className="absolute inset-0 -z-10 rounded-full bg-white shadow-sm ring-1 ring-slate-200/70"
                layoutId={`${layoutScope}-length`}
                transition={spring}
              />
            )}
            {formatDurationHours(d)}
          </button>
        ))}
      </div>

      {/* Upcoming day strip */}
      <DayStrip
        active={dayIndex}
        days={days}
        layoutId={`${layoutScope}-day`}
        minutes={minutes}
        onPick={pickDay}
        spring={spring}
        stepMinutes={stepMinutes}
      />

      {/* Interactive hourly day rail (8am – 11pm) */}
      <div className="mt-4 flex gap-2.5 pt-1">
        <div
          aria-hidden="true"
          className="relative w-10 shrink-0"
          style={{ height: (to - from) * PX }}
        >
          {hours.map((t) => (
            <span
              className="absolute right-0 -translate-y-1/2 text-[11px] font-medium text-slate-400 tabular-nums"
              key={t}
              style={{ top: (t - from) * PX }}
            >
              {clock(t)}
            </span>
          ))}
        </div>

        <div
          className={cn(
            "relative flex-1 touch-none select-none rounded-xl",
            starts.length === 0
              ? "cursor-not-allowed"
              : dragging
                ? "cursor-grabbing"
                : "cursor-pointer",
          )}
          data-testid="slot-picker-rail"
          onPointerCancel={() => setDragging(false)}
          onPointerDown={onDown}
          onPointerLeave={() => setGhost(null)}
          onPointerMove={onMove}
          onPointerUp={() => setDragging(false)}
          ref={railRef}
          style={{ height: (to - from) * PX }}
        >
          {start === null && starts.length > 0 && (
            <button
              aria-label={`${day ? longDate(day.date) : "Day"}: no slot selected. Press Enter to place a ${formatDurationHours(minutes)} booking in the first open hour.`}
              className="pointer-events-none absolute inset-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              onClick={placeFirst}
              type="button"
            />
          )}

          {/* Hourly guide lines */}
          {hours.map((t) => (
            <span
              className="pointer-events-none absolute inset-x-0 border-t border-slate-100"
              key={t}
              style={{ top: (t - from) * PX }}
            />
          ))}

          {/* Hours outside court open bounds */}
          {day && day.open[0] > from && (
            <Blocked from={from} kind="past" span={[from, day.open[0]]} />
          )}
          {day && day.open[1] < to && (
            <Blocked from={from} kind="past" span={[day.open[1], to]} />
          )}

          {/* Past / booked blocks */}
          {busyBlocksToRender.map((block, idx) => (
            <Blocked
              from={from}
              key={`${day?.date}-${block.kind}-${block.span[0]}-${idx}`}
              kind={block.kind}
              label={block.label}
              span={block.span}
            />
          ))}

          {/* Hover ghost preview */}
          {ghost !== null && start !== ghost && (
            <div
              className="pointer-events-none absolute inset-x-0 rounded-lg border border-dashed border-emerald-500 bg-emerald-50/75"
              style={{
                top: (ghost - from) * PX + 1,
                height: Math.max(0, minutes * PX - 2),
              }}
            >
              <span className="absolute top-1.5 left-2.5 text-[11px] font-semibold text-emerald-700 tabular-nums leading-4">
                {range(ghost, minutes)}
              </span>
            </div>
          )}

          {/* Empty-day notice when no gap fits selected duration */}
          {starts.length === 0 && (
            <div className="pointer-events-none absolute inset-x-3 top-1/2 z-20 -translate-y-1/2 rounded-xl border border-slate-200 bg-white/95 px-3 py-2.5 text-center text-xs font-medium text-slate-600 shadow-sm backdrop-blur-sm">
              No open {formatDurationHours(minutes)} slots left on this day.
              Pick another date or shorter duration.
            </div>
          )}

          {/* Active placed booking slot */}
          {start !== null && (
            <motion.div
              animate={{
                y: (start - from) * PX + 1,
                height: Math.max(0, minutes * PX - 2),
              }}
              className="absolute inset-x-0 top-0 z-10"
              initial={{
                y: (start - from) * PX + 1,
                height: Math.max(0, minutes * PX - 2),
              }}
              key={dayIndex}
              transition={spring}
            >
              <button
                aria-label={`${longDate(day?.date ?? "")}, ${range(start, minutes)}. Use Up and Down arrow keys to move by hour.`}
                className={cn(
                  "flex h-full w-full items-start justify-between gap-2 overflow-hidden rounded-lg bg-emerald-600 px-2.5 py-1.5 text-left text-xs font-semibold text-white tabular-nums leading-4 shadow-sm outline-none transition-colors duration-150 hover:bg-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2",
                  !dragging && "cursor-grab",
                )}
                data-testid="selected-slot-block"
                onKeyDown={onKey}
                ref={slotButtonRef}
                type="button"
              >
                <span className="truncate">{range(start, minutes)}</span>
                {slotPricePreview && (
                  <span className="shrink-0 rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-bold leading-3 text-white">
                    {slotPricePreview}
                  </span>
                )}
              </button>
            </motion.div>
          )}
        </div>
      </div>

      {/* Legend + Timezone */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <Globe aria-hidden className="size-3.5 text-slate-400" />
          {timezone}
        </span>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-emerald-600" />
            Selected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm border border-amber-300 bg-amber-100" />
            Booked
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm border border-indigo-300 bg-indigo-100" />
            Club Block
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm border border-slate-300 bg-slate-100" />
            Past
          </span>
        </div>
      </div>

      <ConfirmBar
        confirmLabel={confirmLabel}
        day={day}
        fade={fade}
        minutes={minutes}
        onConfirm={() => {
          if (!day || start === null) {
            return;
          }
          onBook?.({ date: day.date, start, minutes });
        }}
        ratePerHour={ratePerHour}
        start={start}
      />
    </div>
  );
}
