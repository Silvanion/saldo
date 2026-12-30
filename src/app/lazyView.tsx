import { lazy, useState, type ComponentType } from "react";

const loaders: (() => Promise<unknown>)[] = [];

/**
 * Jak `React.lazy`, ale raz pobrany widok rysuje się od razu. Samo `lazy` nawet po wczytaniu pliku pokazuje
 * przy pierwszym wejściu „Ładowanie widoku…”, a React trzyma ten ekran do 300 ms.
 */
export function lazyView<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  let loaded: ComponentType<P> | undefined;
  const loadOnce = () => load().then((component) => (loaded = component));
  const LazyComponent = lazy(() => loadOnce().then((component) => ({ default: component }))) as unknown as ComponentType<P>;
  loaders.push(loadOnce);

  // biome-ignore lint/correctness/noComponentHookFactories: fabryka tworzy stabilny komponent widoku wywoływana raz na poziomie modułu.
  return function LazyView(props: P) {
    const [View] = useState<ComponentType<P>>(() => loaded ?? LazyComponent);
    return <View {...props} />;
  };
}

/** Wczytuje pozostałe widoki, gdy aplikacja nic nie robi. Pliki są lokalne, więc nic nie idzie do sieci poza PWA. */
export function preloadViewsWhenIdle(): () => void {
  if (typeof window.requestIdleCallback !== "function") return () => {};
  let cancelled = false;
  let handle = 0;
  const next = (index: number) => {
    if (cancelled || index >= loaders.length) return;
    handle = window.requestIdleCallback(() => {
      // Nieudane wczytanie nie szkodzi: widok spróbuje jeszcze raz przy wejściu.
      loaders[index]().catch(() => undefined).then(() => next(index + 1));
    });
  };
  next(0);
  return () => {
    cancelled = true;
    window.cancelIdleCallback(handle);
  };
}
