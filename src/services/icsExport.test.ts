import { describe, it, expect } from "vitest";
import { buildIcsEvent, escapeIcsText, foldIcsLine, icsFileName } from "./icsExport";

const base = {
  summary: "Czynsz, mieszkanie; kwiecień",
  description: "Kwota: 2 300,00 zł\nKonto: PKO",
  date: "2026-04-10",
  time: "10:00",
  isAllDay: false,
  recurrence: "none" as const,
  reminders: [1440, 120],
  uid: "pay-1",
  now: new Date("2026-04-01T08:00:00Z"),
};

describe("icsExport", () => {
  it("buduje poprawny VEVENT z czasem lokalnym, przypomnieniami i ucieczką znaków", () => {
    const ics = buildIcsEvent(base);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("UID:pay-1@saldo.local");
    expect(ics).toContain("DTSTAMP:20260401T080000Z");
    expect(ics).toContain("DTSTART:20260410T100000");
    expect(ics).toContain("DTEND:20260410T110000");
    expect(ics).toContain("SUMMARY:Czynsz\\, mieszkanie\\; kwiecień");
    expect(ics).toContain("DESCRIPTION:Kwota: 2 300\\,00 zł\\nKonto: PKO");
    expect(ics).toContain("TRIGGER:-PT1440M");
    expect(ics).toContain("TRIGGER:-PT120M");
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect(ics).not.toContain("RRULE");
    // Każda linia kończy się CRLF, bez gołych LF.
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("wydarzenie całodniowe kończy się następnego dnia (także na przełomie roku) i ma powtarzanie", () => {
    const ics = buildIcsEvent({ ...base, date: "2026-12-31", isAllDay: true, recurrence: "monthly", reminders: [0] });
    expect(ics).toContain("DTSTART;VALUE=DATE:20261231");
    expect(ics).toContain("DTEND;VALUE=DATE:20270101");
    expect(ics).toContain("RRULE:FREQ=MONTHLY");
    expect(ics).toContain("TRIGGER:PT0M");
  });

  it("wydarzenie o 23:30 kończy się następnego dnia", () => {
    expect(buildIcsEvent({ ...base, time: "23:30" })).toContain("DTEND:20260411T003000");
  });

  it("zawija długie linie do 75 oktetów bez rozcinania polskich znaków", () => {
    const folded = foldIcsLine("SUMMARY:" + "żółć".repeat(40));
    for (const line of folded.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(folded.split("\r\n").map((l, i) => (i === 0 ? l : l.slice(1))).join("")).toBe("SUMMARY:" + "żółć".repeat(40));
  });

  it("escapeIcsText ucieka ukośnik wsteczny", () => {
    expect(escapeIcsText("a\\b")).toBe("a\\\\b");
  });

  it("nazwa pliku bez polskich znaków i znaków specjalnych", () => {
    expect(icsFileName("Rata kredytu – Łódź!", "2026-04-10")).toBe("saldo-przypomnienie-rata-kredytu-lodz-2026-04-10.ics");
  });
});
