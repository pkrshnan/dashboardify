import type { Token } from "../api";
import { PageHead } from "../components/page-head";
import { href } from "../lib/router";
import { Calendars } from "./calendars";
import { Devices } from "./devices";
import { General } from "./general";
import { Notifications } from "./notifications";
import { Overview } from "./overview";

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
