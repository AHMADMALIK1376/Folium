/** Sections: runs of pages with their own paper and margins.
 *
 * The document's page setup is the first section's. A section break starts a
 * new page and a new section, and carries that section's setup itself — so a
 * document with no breaks is simply one section, as every document was before
 * sections existed, and nothing needs migrating.
 *
 * "Section settings never leak": each break holds a complete setup of its own,
 * copied when the break is made, and changing one section changes exactly one
 * place — the document's setup for the first section, its break for any other.
 */
import type { Node as PMNode } from "@tiptap/pm/model";

import { pageDimensions, type Margins, type Orientation, type PageSetup, type PageSize } from "./pageSetup";

/** What a section decides: the paper and the margins. Headers and footers stay
 *  the document's, shared by every section. */
export type SectionSetup = { size: PageSize; orientation: Orientation; margins: Margins };

export type Section = {
  setup: SectionSetup;
  /** Where the section starts: 0, or the position of its break. */
  from: number;
};

export const PX_PER_IN = 96;

export function sectionSetupOf(setup: PageSetup | SectionSetup): SectionSetup {
  return { size: setup.size, orientation: setup.orientation, margins: { ...setup.margins } };
}

/** Every section of `doc`, in order, the first taking `base`. */
export function sectionsOf(doc: PMNode, base: SectionSetup): Section[] {
  const sections: Section[] = [{ setup: base, from: 0 }];
  doc.forEach((node, offset) => {
    if (node.type.name === "sectionBreak") {
      sections.push({ setup: node.attrs as SectionSetup, from: offset });
    }
  });
  return sections;
}

/** The index of the section holding `pos`. */
export function sectionIndexAt(sections: Section[], pos: number): number {
  let index = 0;
  for (let i = 1; i < sections.length; i++) if (sections[i].from < pos) index = i;
  return index;
}

/** A section's page in CSS pixels: the sheet, and where text runs on it. */
export type SectionGeometry = {
  pageWidth: number;
  pageHeight: number;
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  marginLeft: number;
};

export function geometryOfSection(setup: SectionSetup): SectionGeometry {
  const { width, height } = pageDimensions(setup as PageSetup);
  return {
    pageWidth: width * PX_PER_IN,
    pageHeight: height * PX_PER_IN,
    marginTop: setup.margins.top * PX_PER_IN,
    marginRight: setup.margins.right * PX_PER_IN,
    marginBottom: setup.margins.bottom * PX_PER_IN,
    marginLeft: setup.margins.left * PX_PER_IN,
  };
}

/** Where each section's text column sits across a sheet as wide as the widest
 *  page: pages are centred, as Word draws a landscape page among portrait ones. */
export function columns(geometries: SectionGeometry[]) {
  const width = Math.max(...geometries.map((g) => g.pageWidth));
  return {
    width,
    columns: geometries.map((g) => {
      const pageLeft = (width - g.pageWidth) / 2;
      return { pageLeft, left: pageLeft + g.marginLeft, width: Math.max(1, g.pageWidth - g.marginLeft - g.marginRight) };
    }),
  };
}

/** A short name for a setup: "A4 · Landscape". */
export function describeSection(setup: SectionSetup): string {
  const size = { a4: "A4", letter: "Letter", legal: "Legal" }[setup.size];
  return `${size} · ${setup.orientation === "landscape" ? "Landscape" : "Portrait"}`;
}
