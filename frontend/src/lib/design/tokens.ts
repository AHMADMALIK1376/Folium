/**
 * The Folium colour tokens, by name, with what each is for.
 *
 * The values live in globals.css (one --fo-* variable per token for light and
 * dark). This list is what the /design page shows and what globals.test.ts
 * checks: every name here must have both a light and a dark value, and every
 * pair in TEXT_PAIRS must keep 4.5:1 in both themes.
 */

export type TokenGroup = "Brand" | "AI" | "Ink and surfaces" | "States";

export interface ColourToken {
  name: string;
  group: TokenGroup;
  usage: string;
}

export const COLOUR_TOKENS: ColourToken[] = [
  { name: "carmine-500", group: "Brand", usage: "Primary buttons, links, focus ring, the logo red" },
  { name: "carmine-600", group: "Brand", usage: "Hover and pressed primary" },
  { name: "carmine-700", group: "Brand", usage: "Headings, destructive actions" },
  { name: "carmine-100", group: "Brand", usage: "Selected rows, pressed toggles" },
  { name: "carmine-50", group: "Brand", usage: "Hover backgrounds" },
  { name: "on-carmine", group: "Brand", usage: "Text on a carmine-500 fill" },
  { name: "mint-700", group: "AI", usage: "AI text and AI buttons" },
  { name: "mint-400", group: "AI", usage: "AI icons and panel borders, never text on white" },
  { name: "mint-100", group: "AI", usage: "AI preview cards and chips" },
  { name: "on-mint", group: "AI", usage: "Text on a mint-700 fill" },
  { name: "ink-900", group: "Ink and surfaces", usage: "Primary text" },
  { name: "ink-600", group: "Ink and surfaces", usage: "Secondary text, captions, icons" },
  { name: "ink-400", group: "Ink and surfaces", usage: "Placeholders and disabled only (3.9:1)" },
  { name: "line", group: "Ink and surfaces", usage: "Borders and dividers" },
  { name: "canvas", group: "Ink and surfaces", usage: "App background behind pages" },
  { name: "paper", group: "Ink and surfaces", usage: "Cards, dialogs, panels, menus" },
  { name: "page", group: "Ink and surfaces", usage: "The document page (white in both themes)" },
  { name: "page-ink", group: "Ink and surfaces", usage: "Text on the page" },
  { name: "success", group: "States", usage: "Saved, accepted" },
  { name: "warning", group: "States", usage: "Warning icons and borders (text stays ink)" },
  { name: "danger", group: "States", usage: "Errors and delete" },
  { name: "info", group: "States", usage: "Tips and help links" },
  { name: "suggest-add", group: "States", usage: "Inserted text in Suggest mode (underlined)" },
  { name: "suggest-del", group: "States", usage: "Deleted text in Suggest mode (struck through)" },
];

/** [text, background]: pairs the interface sets text in, which must keep 4.5:1. */
export const TEXT_PAIRS: [string, string][] = [
  ["ink-900", "canvas"],
  ["ink-900", "paper"],
  ["ink-600", "paper"],
  ["neutral-500", "paper"],
  ["carmine-500", "paper"],
  ["carmine-700", "paper"],
  ["carmine-700", "carmine-100"],
  ["on-carmine", "carmine-500"],
  ["mint-700", "paper"],
  ["mint-700", "mint-100"],
  ["on-mint", "mint-700"],
  ["page-ink", "page"],
  ["success", "paper"],
  ["info", "paper"],
  ["suggest-add", "page"],
  ["suggest-del", "page"],
];
