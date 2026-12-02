import { notFound } from "next/navigation";

import { TokenSheet } from "@/components/design/TokenSheet";

export const metadata = { title: "Design tokens · Folium" };

/**
 * A development-only page that shows every design token in both themes, so a
 * change to globals.css can be checked by eye. Production returns 404: it is a
 * tool for building Folium, not part of the product.
 */
export default function DesignPage() {
  if (process.env.NODE_ENV === "production" && process.env.FOLIUM_DESIGN_PAGE !== "1") notFound();
  return <TokenSheet />;
}
