import { notFound } from "next/navigation";

import { PaginationSpike } from "./PaginationSpike";

export const metadata = { title: "Pagination spike · Folium" };

/** SPIKE (#53): development-only harness for measure-and-decorate pagination. */
export default function PaginationSpikePage() {
  if (process.env.NODE_ENV === "production" && process.env.FOLIUM_DESIGN_PAGE !== "1") notFound();
  return <PaginationSpike />;
}
