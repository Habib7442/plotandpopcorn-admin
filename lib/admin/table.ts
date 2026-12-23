// Responsive table classes: a normal table from md up; below md each row is a
// stacked card with the column name (data-label) before each value. Same DOM
// at every size, so labels and buttons stay unique (rules A1, A13).

export const th = "px-4 py-3 text-left text-xs font-medium text-muted-foreground whitespace-nowrap";

export const td =
  "px-4 md:py-3 max-md:flex max-md:items-start max-md:gap-3 max-md:py-1.5 " +
  "max-md:before:w-28 max-md:before:shrink-0 max-md:before:text-xs max-md:before:text-muted-foreground max-md:before:content-[attr(data-label)]";

/** First cell of a row: full width on small screens, no label. */
export const tdTitle = "px-4 md:py-3 max-md:block max-md:pb-2";

/** Actions cell. */
export const tdActions = "px-4 md:py-3 max-md:block max-md:pt-3";

export const tr = "align-top max-md:block max-md:py-3 md:hover:bg-muted/30";

export const tableWrap = "overflow-x-auto rounded-xl border";
export const table = "w-full text-sm";
export const thead = "border-b bg-muted/40 max-md:hidden";

/** Visible text link for row actions (rule A13). */
export const rowLink = "font-medium underline-offset-4 hover:underline";
