// Joins the app, the driver and the drawing with the page and the phone. Part of the plan: never change this file.
// It decides nothing. Whoever looks for a rule finds it in src/core, src/app or src/ui/driver.ts.
import { App as Android } from '@capacitor/app';
import { Component, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import models from '../../data/models.json';
import starter from '../../data/starter.json';
import checkerTest from '../../data/try-the-checker.json';
import tutorTest from '../../data/try-the-tutor.json';
import servicesText from '../../services.txt?raw';
import { createApp } from '../app/app.ts';
import type { App } from '../app/app.ts';
import { AppError, toAppError } from '../core/errors.ts';
import type { ListFile, ModelsFile } from '../core/types.ts';
import type { CheckerTest, TutorTest } from '../core/tryout.ts';
import { ask, readServices } from '../io/ai.ts';
import { deviceClock } from '../io/clock.ts';
import { openGitHub, ownRepo } from '../io/github.ts';
import { openKeys } from '../io/keys.ts';
import { oneTab } from '../io/onetab.ts';
import { devicePhone, phoneError } from '../io/phone.ts';
import type { Phone } from '../io/phone.ts';
import { openStore } from '../io/store.ts';
import { secondCopy } from '../io/unsent.ts';
import type { Act, Light, Look, Theme, View } from './blocks.ts';
import { createDriver } from './driver.ts';
import type { Driver } from './driver.ts';
import { errorText } from './errors.ts';
import type { Outside } from './inner.ts';
import { isDay, isWide, paint, saveLook, setTextScale, storedLook, watchKeyboard, watchLook } from './look.ts';
import { Screen } from './screen.tsx';
import { elsewhereView } from './show/index.ts';

const root = document.documentElement;
const fetcher: typeof fetch = (address, init) => fetch(address, init);
const lookNow = (): Look => { const { theme, light } = storedLook(); return { theme, light, wide: isWide() }; };
/** For the drawing: night or day, never auto */
const drawnLook = (look: Look): Look => ({ ...look, light: isDay(look.light) ? 'day' : 'night' });

/** The phone's own errors get one of the app's codes */
const told = <T,>(work: Promise<T>): Promise<T> => work.catch((error: unknown) => { throw phoneError(error); });

function outside(phone: Phone | null, trouble: (error: unknown) => void, useHere: () => void): Outside {
  const speaker = 'speechSynthesis' in window ? window.speechSynthesis : null;
  let awake = false;
  return {
    look: lookNow,
    paint: (theme: Theme, light: Light) => {
      saveLook(theme, light);
      paint({ theme, light });
      phone?.setLook({ theme, light }).catch(trouble);
    },
    online: () => navigator.onLine,
    copy: (text) => told(phone === null ? navigator.clipboard.writeText(text) : phone.clipboardWrite({ text })),
    paste: () => told(phone === null ? navigator.clipboard.readText() : phone.clipboardRead().then((read) => read.text)),
    open: (link) => {
      if (!link.startsWith('https://')) return false;
      const opened = window.open(link, '_blank', phone === null ? '' : 'noopener');
      if (phone !== null) return true;
      if (opened === null) return false;
      opened.opener = null;
      return true;
    },
    minimize: () => { if (phone !== null) Android.minimizeApp().catch(trouble); },
    closeKeyboard: () => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); },
    awake: (on) => {
      if (on === awake) return;
      awake = on;
      phone?.keepAwake({ on }).catch(trouble);
    },
    speak: (text) => {
      if (phone !== null) { (text === null ? phone.stopSpeaking() : phone.speak({ text })).catch(trouble); return; }
      speaker?.cancel();
      if (text !== null) speaker?.speak(new SpeechSynthesisUtterance(text));
    },
    secure: (on) => { phone?.secureScreen({ on }).catch(trouble); },
    ownRepo: (token) => ownRepo(token, fetcher),
    licences: async () => (await import('../../data/licences.json')).default,
    fetcher,
    useHere,
    keepStorage: () => navigator.storage.persist(),
  };
}
/** A page that can't be drawn says so. Without this the screen would stay empty */
class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError(): { broken: boolean } { return { broken: true }; }
  override componentDidCatch(): void { root.dataset['app'] = 'failed'; }
  override render(): ReactNode { return this.state.broken ? <p role="alert">{errorText('BUG')}</p> : this.props.children; }
}
function Page({ driver }: { driver: Driver }) {
  const view = useSyncExternalStore(driver.subscribe, driver.view);
  return <Screen view={view} look={drawnLook(driver.ui().look)} act={(what: Act) => { driver.act(what).catch(() => { driver.trouble('BUG'); }); }} />;
}
function connectPage(app: App, driver: Driver, phone: Phone | null): void {
  const trouble = (error: unknown): void => { driver.trouble(toAppError(error).code); };
  const wake = (): void => { driver.changed(); app.resume().catch(trouble); };
  const scale = (): void => { phone?.info().then(({ fontScale, webView }) => { setTextScale(fontScale); root.dataset['webview'] = webView.split('.')[0] ?? ''; }, trouble); };
  const rest = (): void => { app.pause().catch(trouble); };
  if (phone === null) {
    document.addEventListener('visibilitychange', () => { if (document.hidden) rest(); else wake(); });
    addEventListener('pagehide', rest);
    addEventListener('keydown', (event) => { if (event.key === 'Escape' && !event.isComposing) driver.back(); });
  } else {
    Android.addListener('pause', rest).catch(trouble);
    Android.addListener('resume', () => { scale(); wake(); }).catch(trouble);
    Android.addListener('backButton', () => { driver.back(); }).catch(trouble);
    addEventListener('textsize', scale); // from PhonePlugin: changed while the app stays open
    scale();
  }
  for (const name of ['pointerdown', 'keydown'] as const) addEventListener(name, () => { driver.touched(); }, { passive: true });
  addEventListener('online', wake);
  addEventListener('offline', () => { driver.changed(); });
  addEventListener('unhandledrejection', () => { driver.trouble('BUG'); });
  watchLook(() => { paint(driver.ui().look); driver.changed(); });
  watchKeyboard();
  setInterval(() => { if (!document.hidden) driver.tick(); }, 1_000);
}
/** Starts everything and shows it in place. Never rejects: what goes wrong stands on the page */
export async function start(place: HTMLElement): Promise<void> {
  const shown = createRoot(place);
  const phone = devicePhone();
  const say = (view: View, act: (what: Act) => void): void => { shown.render(<Safe><Screen view={view} look={drawnLook(lookNow())} act={act} /></Safe>); };
  try {
    paint(storedLook());
    root.dataset['build'] = __BUILD_ID__;
    const tab = phone === null ? oneTab(navigator.locks, new BroadcastChannel('next-topic')) : null;
    const useHere = (): void => { (tab === null ? Promise.resolve() : tab.askForIt()).then(() => { location.reload(); }, () => { location.reload(); }); };
    const elsewhere = (): void => { root.dataset['app'] = 'elsewhere'; say(elsewhereView(), (what) => { if (what.do === 'use here') useHere(); }); };
    let app: App | null = null;
    if (tab !== null && !(await tab.take(async () => { await app?.pause(); app?.stop(); elsewhere(); }))) { elsewhere(); return; }

    const addresses = readServices(servicesText);
    app = createApp({
      store: await openStore('next-topic', elsewhere), copy: secondCopy(phone), phone, keys: openKeys(phone, 'next-topic-keys'), clock: deviceClock, online: () => navigator.onLine,
      ask: (input) => ask(input, addresses, { fetch: fetcher, clock: deviceClock, online: () => navigator.onLine }),
      github: (repo, token) => openGitHub({ repo, token, fetch: fetcher }),
      starter: starter as ListFile, models: models as ModelsFile, tutor_test: tutorTest as TutorTest, checker_test: checkerTest as CheckerTest,
    });
    let driver: Driver | null = null;
    const trouble = (error: unknown): void => { driver?.trouble((error instanceof AppError ? error : phoneError(error)).code); };
    driver = createDriver(app, deviceClock, outside(phone, trouble, useHere), { laptop: phone === null, version: __VERSION__ });
    shown.render(<Safe><Page driver={driver} /></Safe>);
    connectPage(app, driver, phone);
    await app.start();
    root.dataset['app'] = 'ready';
  } catch (error) {
    root.dataset['app'] = 'failed';
    shown.render(<p role="alert">{errorText(toAppError(error).code)}</p>);
  }
}
