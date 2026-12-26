/**
 * Wyjście okna i jego tła. Wejście jest w CSS (`dialog-panel` i `dialog-backdrop` w index.css), bo animacja CSS
 * biegnie płynnie także wtedy, gdy okno dopiero się wypełnia. Animację `y` z motion/react liczy główny wątek.
 */
export const dialogMotion = {
  exit: { opacity: 0 },
  transition: { duration: 0.12 }
};

export const backdropMotion = dialogMotion;
