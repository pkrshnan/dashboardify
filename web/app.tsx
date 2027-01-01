import { render } from "preact";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { HomeView } from "../src/home/types";
import { fetchHome, savedToken, saveToken, type Token, Unauthorized } from "./api";
import { Sidebar, TabBar } from "./components/nav";
import { Scenery } from "./components/scenery";
import { SignIn } from "./components/sign-in";
import { type Now, nowIn } from "./lib/clock";
import { type SceneName, sceneAt, showScene } from "./lib/scene";
import { startServiceWorker } from "./lib/service-worker";
import { PHONE_QUERY, useMedia } from "./lib/use-media";
import { useRoute } from "./lib/use-route";
import { AppContext } from "./modules/context";
import { MODULES, MORE, pageFor } from "./modules/index";
import type { LoadedHome } from "./modules/types";
import { tokenFromHash } from "./settings/sign-in-link";

const REFRESH_MS = 5 * 60_000;
const TICK_MS = 15_000;

function App() {
  const [token, setToken] = useState<Token>(tokenFromLink);
  const [signIn, setSignIn] = useState<"no" | "ask" | "failed" | "setup">("no");
  if (signIn !== "no") {
    return (
      <SignIn
        failed={signIn === "failed"}
        setup={signIn === "setup"}
        onToken={(t) => {
          saveToken(t);
          setToken(t);
          setSignIn("no");
        }}
      />
    );
  }
  const unauthorized = (setup: boolean) => {
    saveToken(null);
    if (setup) {
      setSignIn("setup");
    } else {
      setSignIn(token ? "failed" : "ask");
    }
    setToken(null);
  };
  return <Shell token={token} onUnauthorized={unauthorized} />;
}

function tokenFromLink(): Token {
  const linked = tokenFromHash(window.location.hash);
  if (!linked) {
    return savedToken();
  }
  saveToken(linked);
  history.replaceState(null, "", window.location.pathname);
  return linked;
}

function Shell(props: { token: Token; onUnauthorized: (setup: boolean) => void }) {
  const { token, onUnauthorized } = props;
  const route = useRoute();
  const isPhone = useMedia(PHONE_QUERY);
  const { view, error, load } = useHome(token, onUnauthorized);
  const now = useNow(view?.timeZone);
  const scene = useScene(now);
  const home: LoadedHome | null = view && now ? { view, now, load } : null;
  const { module, params } = pageFor(route.path);
  const View = module.view;
  const current = module.under ?? module.id;

  return (
    <AppContext.Provider value={{ token, onUnauthorized, isPhone }}>
      <div class="frame">
        {!isPhone && <Sidebar modules={MODULES} current={current} />}
        <div class="frame-page">
          <Scenery scene={scene} tall={module.scenery === "tall"} isPhone={isPhone} />
          {module.needsHome && !home ? (
            <p class="sign-in muted">{error ? "Can't reach the server." : ""}</p>
          ) : (
            <View route={route} params={params} home={home} />
          )}
        </div>
        {isPhone && <TabBar modules={MODULES} current={current} more={MORE} />}
      </div>
    </AppContext.Provider>
  );
}

function useHome(token: Token, onUnauthorized: (setup: boolean) => void) {
  const [view, setView] = useState<HomeView | null>(null);
  const [error, setError] = useState(false);
  // why: a ref, so a new callback on each render doesn't restart the timer
  const unauthorized = useRef(onUnauthorized);
  unauthorized.current = onUnauthorized;

  const load = useCallback(async () => {
    try {
      setView(await fetchHome(token));
      setError(false);
    } catch (err) {
      if (err instanceof Unauthorized) {
        unauthorized.current(err.setup);
        return;
      }
      setError(true);
    }
  }, [token]);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const today = view ? nowIn(view.timeZone).date : null;
  const viewDate = view?.date;
  useEffect(() => {
    if (today && viewDate && today !== viewDate) {
      load();
    }
  }, [today, viewDate, load]);

  return { view, error, load };
}

function useNow(timeZone: string | undefined): Now | null {
  const [at, setAt] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setAt(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return timeZone ? nowIn(timeZone, at) : null;
}

// why: the browser's clock stands in until the server's time zone is known
function useScene(now: Now | null): SceneName {
  const scene = sceneAt(now?.minutes ?? minutesHere());
  useLayoutEffect(() => showScene(scene), [scene]);
  return scene;
}

function minutesHere(): number {
  const here = new Date();
  return here.getHours() * 60 + here.getMinutes();
}

const root = document.getElementById("app");
if (root) {
  render(<App />, root);
  // why: without a touch listener Safari never applies :active
  document.addEventListener("touchstart", () => undefined, { passive: true });
  startServiceWorker();
}
