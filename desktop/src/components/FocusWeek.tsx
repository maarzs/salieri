import { useMemo, useState } from "react";

import {weekRecap} from '../utils/weekRecap';
import { weekDays, parseLocalISODate, type FocusBlock, type Routine } from '../utils/week';
import './focusWeek.css';

interface FocusWeekProps {
  blocks: FocusBlock[];
  today: string;
  routines: Routine[];
}

function formatMinutes(total: number): string {
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
}

export function FocusWeek({ blocks, today, routines }: FocusWeekProps) {
  const todayDate = useMemo(() => parseLocalISODate(today), [today]);
  const days = useMemo(()=>weekDays(blocks,todayDate ?? new Date(),routines),[blocks,todayDate,routines]);
  const anchorKey = days[6].iso;
  const [selectedIso, setSelectedIso] = useState<string>(anchorKey);

  const selected = useMemo(
    () => days.find((d) => d.iso === selectedIso) ?? days[days.length - 1],
    [days, selectedIso],
  );

  const maxMinutes = useMemo(
    () => Math.max(1, ...days.map((d) => d.minutes)),
    [days],
  );
  const recap = useMemo(()=>weekRecap(blocks,todayDate ?? new Date()),[blocks,todayDate]);
  const totalMinutes=recap.total;
  const delta=totalMinutes-recap.previous;

  const hasAnyFocus = totalMinutes > 0;
  const hasAnyRoutines = routines.length > 0;

  return (
    <section className="focus-week" aria-labelledby="focus-week-heading">
      <header className="fw-head">
        <h3 id="focus-week-heading">Last 7 days</h3>
        <p className="fw-sub">
          {formatMinutes(totalMinutes)} focused
          {recap.best && <> · {formatMinutes(recap.average)} per session on average
            <br/>Best day · {recap.best.toLocaleDateString(undefined,{weekday:'short'})} ({formatMinutes(recap.bestMinutes)})</>}
          {recap.previous>0 && <>{delta===0?' · Same as last week':' · '+formatMinutes(Math.abs(delta))+(delta>0?' more':' less')+' than last week'}</>}
        </p>
      </header>

      {!hasAnyFocus && !hasAnyRoutines ? (
        <p className="fw-empty">No focus sessions or routines in the last 7 days.</p>
      ) : (
        <div className="fw-chart" role="list" aria-label="Seven day focus and routine summary">
          {days.map((d) => {
            const isSelected = d.iso === selected.iso;
            const isToday = d.iso === anchorKey;
            const heightPct = d.minutes > 0 ? Math.max(8, Math.round((d.minutes / maxMinutes) * 100)) : 0;
            const ariaLabel =
              `${d.fullLabel}: ${formatMinutes(d.minutes)} focused, ` +
              `${d.completedRoutines} of ${d.scheduled} routines complete`;
            return (
              <div className="fw-col" role="listitem" key={d.iso}>
                <button
                  type="button"
                  className={`fw-day${isSelected ? " is-selected" : ""}${isToday ? " is-today" : ""}`}
                  aria-pressed={isSelected}
                  aria-label={ariaLabel}
                  onClick={() => setSelectedIso(d.iso)}
                >
                  <span className="fw-bar-wrap" aria-hidden="true">
                    <span className="fw-bar-value">
                      {d.minutes > 0 ? d.minutes : "—"}
                    </span>
                    <span className="fw-bar-track">
                      <span
                        className="fw-bar"
                        style={{ height: `${heightPct}%` }}
                      />
                    </span>
                  </span>
                  <span className="fw-day-label" aria-hidden="true">
                    {d.shortLabel}
                  </span>
                  <span className="fw-day-routines" aria-hidden="true">
                    {d.scheduled ? `${d.completedRoutines}/${d.scheduled}` : "–"}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {selected && (
        <div className="fw-detail" aria-live="polite">
          <h4 className="fw-detail-title">
            {selected.fullLabel}
            {selected.iso === anchorKey ? " · Today" : ""}
          </h4>

          <div className="fw-detail-block">
            <h5>Focus</h5>
            {selected.focusTimes.length === 0 ? (
              <p className="fw-empty-small">No finished focus sessions this day.</p>
            ) : (
              <p className="fw-times">
                <span className="fw-times-count">
                  {formatMinutes(selected.minutes)} across {selected.focusTimes.length}{" "}
                  session{selected.focusTimes.length === 1 ? "" : "s"}.
                </span>{" "}
                Finished at {selected.focusTimes.join(", ")}.
              </p>
            )}
          </div>

          <div className="fw-detail-block">
            <h5>Routines</h5>
            {selected.routineRows.length === 0 ? (
              <p className="fw-empty-small">No routines to show.</p>
            ) : (
              <ul className="fw-routines">
                {selected.routineRows.map((row, idx) => (
                  <li key={`${row.title}-${idx}`} className={`fw-routine is-${row.status.replace(" ", "-")}`}>
                    <span className="fw-routine-title">{row.title}</span>
                    <span className="fw-routine-status">
                      {row.status === "complete"
                        ? "Complete"
                        : row.status === "pending" ? "Pending" : row.status === "missed"
                          ? "Not done"
                          : "Not scheduled"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
