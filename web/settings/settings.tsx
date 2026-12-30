// The Settings page (docs/scenery.md): at `#/settings` a panel per section with what is set now,
// each leading to the section at `#/settings/<section>`, where it is changed.

import type { Token } from "../api";
import { PageHead } from "../components/page-head";
import { href } from "../lib/router";
import { Calendars } from "./calendars";
import { Devices } from "./devices";
import { General } from "./general";
import { Notifications } from "./notifications";
import { Overview } from "./overview";

/** What every section gets: the token, and what to do when the server says it's no good. */
export interface SectionProps {
  token: Token;
  onUnauthorized: (setup: boolean) => void;
}

const VIEWS: Record<string, (props: SectionProps) => preact.JSX.Element> = {
  general: General,
  devices: Devices,
  calendars: Calendars,
  notifications: Notifications,
};

interface Props extends SectionProps {
  section?: string;
}

/** Every section at a glance, or one section with a way back. */
export function Settings({ section, ...props }: Props) {
  const View = section ? VIEWS[section] : undefined;
  if (!View) {
    return (
      <main class="page">
        <PageHead title="Settings" />
        <Overview {...props} />
      </main>
    );
  }
  return (
    <main class="page settings">
      <PageHead title="Settings">
        <a class="soft-button" href={href("/settings")}>
          ‹ All settings
        </a>
      </PageHead>
      <div class="panel">
        <View {...props} />
      </div>
    </main>
  );
}
