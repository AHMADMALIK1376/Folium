import { AutoformatSettings } from "@/components/settings/AutoformatSettings";

export const metadata = { title: "Preferences · Folium" };

/** S2 Preferences. Autoformat first (#61); theme, default font and AI join
 *  it in later steps. */
export default function PreferencesPage() {
  return (
    <div className="grid max-w-[720px] gap-5">
      <h1 className="text-[24px] font-bold text-ink-900">Preferences</h1>
      <AutoformatSettings />
    </div>
  );
}
