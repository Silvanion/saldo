/**
 * @vitest-environment jsdom
 */
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { HELP_SECTIONS, helpArticles } from "../content/helpContent";
import { HelpView } from "./HelpView";

const search = (query: string) => fireEvent.change(screen.getByLabelText("Szukaj w pomocy"), { target: { value: query } });
const questions = () => Array.from(document.querySelectorAll("summary")).map((element) => element.textContent);

describe("HelpView", () => {
  afterEach(cleanup);

  it("pokazuje wszystkie artykuły w działach", () => {
    render(<HelpView onOpenTour={() => {}} />);
    expect(questions()).toHaveLength(helpArticles.length);
    expect(new Set(helpArticles.map((article) => article.section))).toEqual(new Set(HELP_SECTIONS));
    expect(new Set(helpArticles.map((article) => article.id)).size).toBe(helpArticles.length);
  });

  it("znajduje odpowiedź bez polskich znaków i po dawnej nazwie", () => {
    render(<HelpView onOpenTour={() => {}} />);
    search("klucz sniegu");
    expect(questions()).toEqual([]);
    expect(screen.getByRole("status").textContent).toContain("klucz sniegu");
    search("kula sniezna");
    expect(questions()).toEqual(["Jak sprawdzić, co da nadpłata kredytu?"]);
    search("Runway");
    expect(questions()).toEqual(["Na ile miesięcy wystarczy poduszka?"]);
  });
});
