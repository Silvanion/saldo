/**
 * Jeden ruch dla wszystkich okien: krótkie podniesienie z dołu, bez skalowania.
 * Na telefonie okno jest arkuszem przy dolnej krawędzi (klasa `dialog-panel` w index.css).
 * Przy systemowym „ogranicz ruch” `MotionConfig` zostawia samo przenikanie.
 */
const ease: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const dialogMotion = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 8 },
  transition: { duration: 0.2, ease }
};

export const backdropMotion = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.15 }
};
