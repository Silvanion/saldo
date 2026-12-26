import React, { useState } from "react";
import { ChevronDown, CirclePlay, Search } from "lucide-react";
import { HELP_SECTIONS, helpArticles, type HelpArticle } from "../content/helpContent";
import { normalizeSmartRuleText } from "../utils/text";

/** Każde słowo zapytania musi wystąpić w pytaniu, odpowiedzi albo słowach kluczowych. */
function matches(article: HelpArticle, query: string) {
  const text = normalizeSmartRuleText([article.section, article.question, ...article.answer, article.keywords].join(" "));
  return normalizeSmartRuleText(query).split(/\s+/).every((word) => text.includes(word));
}

export function HelpView({ onOpenTour }: { onOpenTour: () => void }) {
  const [query, setQuery] = useState("");
  const isSearching = query.trim() !== "";
  const found = isSearching ? helpArticles.filter((article) => matches(article, query)) : helpArticles;

  return (
    <div className="w-full max-w-3xl space-y-6 pb-8" id="help-view-container">
      <div>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight text-text-main">Pomoc</h2>
          <button
            type="button"
            id="btn-open-tour"
            onClick={onOpenTour}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-text-main hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            <CirclePlay className="h-4 w-4 text-brand" aria-hidden="true" /> Pokaż samouczek
          </button>
        </div>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-text-muted" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Szukaj w pomocy"
            placeholder="Czego szukasz? Na przykład: import"
            className="min-h-12 w-full rounded-xl border border-border bg-surface pl-11 pr-3 text-base text-text-main placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          />
        </div>
      </div>

      {found.length === 0 && (
        <p className="text-base text-text-muted" role="status">Nie ma odpowiedzi na „{query.trim()}”. Spróbuj jednego, krótszego słowa.</p>
      )}

      {HELP_SECTIONS.map((section) => {
        const articles = found.filter((article) => article.section === section);
        if (articles.length === 0) return null;
        return (
          <section key={section} aria-label={section}>
            <h3 className="mb-2 text-base font-semibold text-text-main">{section}</h3>
            <div className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-surface shadow-xs">
              {articles.map((article) => (
                <details key={article.id} id={`help-${article.id}`} className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-base font-medium text-text-main hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring sm:px-5 [&::-webkit-details-marker]:hidden">
                    {article.question}
                    <ChevronDown className="h-5 w-5 shrink-0 text-text-muted transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <div className="space-y-2 px-4 pb-4 text-base leading-relaxed text-text-muted sm:px-5">
                    {article.answer.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                  </div>
                </details>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
