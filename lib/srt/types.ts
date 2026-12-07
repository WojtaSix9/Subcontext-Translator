/** Jeden wpis napisów. Timecody to niezmienne ciągi znaków (nigdy ich nie przeliczamy). */
export interface SrtEntry {
  /** Oryginalny numer wpisu z pliku (przy braku numeru: pozycja, patrz warning `missing-index`). */
  index: number;
  /** Np. "00:00:01,000" lub "00:00:01.000" – dokładnie jak w źródle. */
  start: string;
  end: string;
  /** Tekst wpisu, jedna pozycja na linię. Pusta tablica = wpis bez tekstu. */
  lines: string[];
  /** Ewentualny ogon po timecodzie (np. współrzędne "X1:100 X2:200"), zachowany 1:1. */
  timingSuffix?: string;
}

export type SrtWarningCode =
  | "missing-index"
  | "duplicate-index"
  | "non-sequential-index"
  | "empty-text"
  | "skipped-line";

export interface SrtWarning {
  code: SrtWarningCode;
  /** Pozycja wpisu w pliku (0-based) lub numer linii dla `skipped-line`. */
  position: number;
  message: string;
}

export interface SrtFile {
  entries: SrtEntry[];
  warnings: SrtWarning[];
}
