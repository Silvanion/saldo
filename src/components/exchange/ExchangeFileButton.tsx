import React, { useRef } from "react";
import { backupFileAccept } from "../../utils/nativeFileSave";

interface ExchangeFileButtonProps {
  id: string;
  className: string;
  disabled?: boolean;
  onFile: (text: string) => void;
  children: React.ReactNode;
}

/** Przycisk wyboru pliku wymiany z drugiego urządzenia. */
export function ExchangeFileButton({ id, className, disabled, onFile, children }: ExchangeFileButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const read = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // ten sam plik da się wybrać ponownie po błędzie
    if (file) onFile(await file.text());
  };
  return (
    <>
      <button type="button" id={id} disabled={disabled} onClick={() => inputRef.current?.click()} className={className}>
        {children}
      </button>
      <input ref={inputRef} id={`${id}-input`} type="file" accept={backupFileAccept(".json")} onChange={(e) => void read(e)} className="hidden" aria-hidden="true" tabIndex={-1} />
    </>
  );
}
