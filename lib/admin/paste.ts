// Shared shape for "Paste rows" (rule A16): check first, then add.

export type PasteRowResult = { line: number; cells: string[]; error?: string; added?: boolean };

export type PasteState = {
  status: "idle" | "success" | "error";
  message?: string;
  /** Header used for the preview table. */
  columns?: string[];
  rows?: PasteRowResult[];
  /** Source URLs not in the library yet; a type must be chosen before adding. */
  newSources?: { url: string; publisher: string }[];
  /** True when the preview has at least one valid row and nothing blocks adding. */
  canAdd?: boolean;
  /** The text that was checked, put back in the box. */
  text?: string;
  at?: number;
};

export const pasteIdle: PasteState = { status: "idle" };

/** Reads the source types chosen for new source URLs in the preview. */
export function chosenSourceTypes(formData: FormData): Map<string, string> {
  const out = new Map<string, string>();
  for (let i = 0; i < 200; i++) {
    const url = formData.get(`new_source_url_${i}`);
    if (typeof url !== "string") break;
    const type = String(formData.get(`new_source_type_${i}`) ?? "");
    if (type) out.set(url, type);
  }
  return out;
}
