"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { LibraryGate } from "@/components/LibraryGate";
import { MonthRecap, monthName } from "@/components/MonthRecap";
import { Card, fieldClass, Notice, Segmented } from "@/components/ui";
import { WrappedCards } from "@/components/WrappedCards";
import type { Library, RawData } from "@/core/library";
import { toLocalDate } from "@/core/time";
import type { LocalDate } from "@/core/types";
import { availableMonths, availableYears, buildMonthRecap, buildWrapped } from "@/core/wrapped";
import { memoPerObject } from "@/lib/memo";

// Built once per library and year (or month), not again on every render of the page.
const wrappedOf = memoPerObject((library: Library, raw: RawData, year: number, today: LocalDate) => buildWrapped(library, raw, year, { today }));
const monthOf = memoPerObject((library: Library, raw: RawData, month: string, today: LocalDate) => buildMonthRecap(library, raw, month, { today }));

type Mode = "year" | "month";
const MODES: { id: Mode; label: string }[] = [
  { id: "year", label: "Jahr" },
  { id: "month", label: "Monat" },
];

function WrappedContent() {
  const router = useRouter();
  const params = useSearchParams();
  const requested = Number(params.get("year"));
  const requestedMonth = params.get("month");

  return (
    <LibraryGate>
      {({ library, raw }) => {
        const today = toLocalDate(new Date());
        const years = availableYears(library.days, today);
        const months = availableMonths(library.days, today);
        const currentYear = Number(today.slice(0, 4));
        // Months are there all year; the year only from December. Without a year, months it is.
        const mode: Mode = requestedMonth !== null || years.length === 0 ? "month" : "year";
        const setMode = (next: Mode) => router.replace(next === "month" ? `/rueckblick/?month=${months[0] ?? ""}` : "/rueckblick/");

        if (months.length === 0) {
          return (
            <Card title="Rückblick" icon="review">
              <Notice>Noch keine Spielzeit erfasst. Verbinde eine Plattform.</Notice>
            </Card>
          );
        }

        const switcher = years.length > 0 ? <Segmented label="Rückblick" options={MODES} value={mode} onChange={setMode} /> : null;

        if (mode === "month") {
          // The newest month first (also while it is still running), older ones in the list.
          const month = requestedMonth && months.includes(requestedMonth) ? requestedMonth : months[0]!;
          const recap = monthOf(library, raw, month, today);
          return (
            <>
              {switcher}
              <div className="flex items-center justify-between gap-2">
                <h2 className="eyebrow">Monat</h2>
                <select
                  className={`${fieldClass} !rounded-full font-semibold`}
                  aria-label="Monat"
                  value={month}
                  onChange={(e) => router.replace(`/rueckblick/?month=${e.target.value}`)}
                >
                  {months.map((m) => (
                    <option key={m} value={m}>{monthName(m)}</option>
                  ))}
                </select>
              </div>
              {years.length === 0 ? <Notice>Der Jahresrückblick auf {currentYear} erscheint im Dezember.</Notice> : null}
              <MonthRecap key={month} recap={recap} library={library} />
            </>
          );
        }

        const year = years.includes(requested) ? requested : years[0]!;
        const wrapped = wrappedOf(library, raw, year, today);
        return (
          <>
            {switcher}
            <div className="flex items-center justify-between gap-2">
              <h2 className="eyebrow">Jahr</h2>
              <select
                className={`${fieldClass} !rounded-full font-semibold`}
                aria-label="Jahr"
                value={year}
                onChange={(e) => router.replace(`/rueckblick/?year=${e.target.value}`)}
              >
                {years.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            {year === currentYear ? <Notice>Das Jahr läuft noch: Stand heute.</Notice> : null}
            {!years.includes(currentYear) && library.days.some((d) => d.date.startsWith(String(currentYear))) ? (
              <Notice>Der Rückblick auf {currentYear} erscheint im Dezember.</Notice>
            ) : null}
            <WrappedCards key={year} wrapped={wrapped} library={library} />
          </>
        );
      }}
    </LibraryGate>
  );
}

export default function WrappedPage() {
  return (
    <Suspense fallback={<Notice>Lade …</Notice>}>
      <WrappedContent />
    </Suspense>
  );
}
