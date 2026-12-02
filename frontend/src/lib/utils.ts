import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** The Folium type scale (globals.css @theme). tailwind-merge has to be told
 *  these are font sizes: otherwise it reads `text-micro` as a colour and drops
 *  it whenever a colour such as `text-carmine-700` comes after it. */
export const TYPE_SCALE = ["display", "title", "heading", "body", "small", "micro"] as const;

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: [...TYPE_SCALE] }],
    },
  },
});

/** Merge class names, letting later Tailwind utilities win over earlier ones. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
