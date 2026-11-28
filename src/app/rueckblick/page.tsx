"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { LibraryGate } from "@/components/LibraryGate";
import { Card, fieldClass, Notice } from "@/components/ui";
import { WrappedCards } from "@/components/WrappedCards";
import type { Library, RawData } from "@/core/library";
import { toLocalDate } from "@/core/time";
import type { LocalDate } from "@/core/types";
import { availableYears, buildWrapped } from "@/core/wrapped";
import { memoPerObject } from "@/lib/memo";

// Built once per library and year, not again on every render of the page.
const wrappedOf = memoPerObject((library: Library, raw: RawData, year: number, today: LocalDate) => buildWrapped(library, raw, year, { today }));

function WrappedContent() {
  const router = useRouter();
  const requested = Number(useSearchParams().get("year"));

  return (
    <LibraryGate>
      {({ library, raw }) => {
        const today = toLocalDate(new Date());
        const years = availableYears(library.days, today);
        const currentYear = Number(today.slice(0, 4));
        if (years.length === 0) {
          return (
            <Card title="Jahresrückblick" icon="review">
              <Notice>
                {library.days.length === 0
                  ? "Noch keine Spielzeit erfasst. Verbinde eine Plattform."
                  : `Der Rückblick auf ${currentYear} erscheint im Dezember.`}
              </Notice>
            </Card>
          );
        }
        const year = years.includes(requested) ? requested : years[0]!;
        const wrapped = wrappedOf(library, raw, year, today);
        return (
          <>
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
