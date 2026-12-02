import { DataNoticeBanner } from "@/components/DataNotice";
import { StaleSessionGuard } from "@/components/auth/StaleSessionGuard";

/** The editor's own shell: the full width of the window, with the document's
 *  top bar in place of the app header and its outline in place of the folder
 *  sidebar (Frontend Specification §2.6). Same auth boundary as (app): the
 *  middleware guards /documents either way. */
export default function EditorLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* A bfcache restore must not paint the previous session's document. */}
      <StaleSessionGuard />
      <DataNoticeBanner />
      {children}
    </>
  );
}
