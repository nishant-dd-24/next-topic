import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { act as action, group, pair, row, says, topBack, topOpen } from './blocks.ts';
import type { Act, Block, Foot, LessonScreen, Look, NowView, PageView, Place, Tab, View } from './blocks.ts';
import { THEMES } from './generated.ts';
import { Ask, Blocks, Find, Header, Icon, Low, Message, Note, OneBlock, Parts, Past, SheetView } from './parts.tsx';
import { t } from './t.ts';

type Do = (what: Act) => void;
interface Shown<V> { view: V; look: Look; act: Do }
type Layout = (typeof THEMES)[Look['theme']]['layout'];

const TABS: readonly Tab[] = ['now', 'topics', 'notebook', 'settings'];
const TAB_NAMES: Readonly<Record<Tab, string>> = { now: t('nav.now'), topics: t('nav.topics'), notebook: t('nav.notebook'), settings: t('nav.settings') };
const TAB_PLACES: Readonly<Record<Tab, Place>> ={ now: { page: 'now' }, topics: { page: 'topics', list: 'mine' }, notebook: { page: 'notebook' }, settings: { page: 'settings' } };

function Bar({ here, act }: { here: Tab; act: Do }): ReactNode {
  return (
    <nav className="tabs" aria-label={t('nav.pages')} data-ui="tabs">
      {TABS.map((tab) => (
        <button key={tab} type="button" className="tab" aria-current={tab === here ? 'page' : undefined} onClick={() => { act({ do: 'go', to: TAB_PLACES[tab] }); }}>
          <Icon name={tab} />
          {TAB_NAMES[tab]}
        </button>
      ))}
    </nav>
  );
}

const message = (view: View, act: Do): ReactNode => (view.toast === undefined ? null : <Message of={view.toast} act={act} />);

/** The blocks of a page, also those inside others, from top to bottom */
const flat = (kids: Block[]): Block[] => kids.flatMap((each) => (each.is === 'block' || each.is === 'push' ? flat(each.kids) : [each]));

/** The h1 for people who don't see the page. null: none is needed */
function unseen(view: View, layout: Layout): string | null {
  if (view.over !== undefined || view.is === 'lesson') return null;
  if (view.is === 'now') {
    if (layout === 'card') return null;
    return view.question ?? (view.others === null ? t('nav.now') : t('now.others'));
  }
  if (view.top?.is === 'back') return null;
  const blocks = flat(view.body);
  if (blocks.some((each) => each.is === 'title')) return null;
  for (const each of blocks) {
    if (each.is === 'section' || each.is === 'head') return each.text;
    if (each.is === 'empty') return each.head;
  }
  return TAB_NAMES[view.tab ?? 'now'];
}

/** What stands under "Or start with" */
function Rest({ view, look, act }: Shown<NowView>): ReactNode {
  if (view.others === null) return <OneBlock of={says(t('now.noOthers'))} act={act} look={look} />;
  const quick = view.quick ? row(t('now.quick'), t('now.quickWhy'), { go: { do: 'quick check' } }) : null;
  const others = view.others.map((other) => row(other.name, other.why, { go: { do: 'first place', topic: other.topic } }));
  return (
    <>
      <div className="section">
        <h2>{t('now.others')}</h2>
      </div>
      <OneBlock of={group(quick, others)} act={act} look={look} />
      <OneBlock of={pair(action(t('now.showOthers'), { do: 'three others' }), action(t('now.askElse'), { do: 'go', to: { page: 'ask' } }))} act={act} look={look} />
    </>
  );
}

/** A text field, or the ways on. A search brings its own room around it */
function Bottom({ foot, free, act, focus = false }: { foot: Foot; free: boolean; act: Do; focus?: boolean }): ReactNode {
  return foot.is === 'find' ? <Find foot={foot} act={act} /> : <Low foot={foot} free={free} act={act} focus={focus} />;
}

/** Question and answer box stand on top, everything else below them. The free room is at the bottom */
function Now({ view, look, act, hold }: Shown<NowView> & { hold: () => void }): ReactNode {
  const card = THEMES[look.theme].layout === 'card';
  const key = view.box.is === 'box' && view.box.key.startsWith('now ') ? view.box.key.slice(4) : '';
  const openTopic = key === '' ? null : key;
  const opening = useRef<string | null>(null);
  const boxAct: Do = openTopic === null ? act : (what) => {
    const first = what.do === 'type' && what.field === 'answer' && opening.current !== openTopic;
    if (first && !look.wide) hold();
    act(what);
    if (first) {
      opening.current = openTopic;
      act({ do: 'open lesson', topic: openTopic, how: 'lesson' });
    }
  };
  const ask = view.question === undefined ? null : <Ask q={view.question} code={view.code} />;
  const box = <Bottom foot={view.box} free={!card} act={boxAct} />;
  return (
    <>
      <Header top={card ? topOpen('', null, view.menu) : topOpen(view.name, view.parts, view.menu)} act={act} />
      <div className="scroll" tabIndex={-1}>
        {view.notice === undefined ? null : <Note of={view.notice} act={act} />}
        {card ? (
          <div className="x">
            <h1 className="title">{view.name}</h1>
            {view.parts === '' && view.why === undefined ? null : (
              <p className="under">
                {view.parts === '' ? null : <Parts marks={view.parts} />}
                {view.why}
              </p>
            )}
          </div>
        ) : (
          <div className="x first">
            {ask}
            {view.why === undefined ? null : <p className="under">{view.why}</p>}
          </div>
        )}
        <div className="block">
          {card ? (
            <div className="card" data-ui="card">
              {ask}
              {box}
            </div>
          ) : box}
        </div>
        <Rest view={view} look={look} act={act} />
      </div>
      {message(view, act)}
    </>
  );
}

/** The card of the theme that has one, else the answer box */
const boxIn = (place: Element | null): Element | null => place?.querySelector('.card') ?? place?.querySelector('.box') ?? null;

/** held: how far down the box stood on Now, where the first letter was typed. Until that answer is sent, question and box stay there */
function Lesson({ view, look, act, held }: Shown<LessonScreen> & { held: number | null }): ReactNode {
  const card = THEMES[look.theme].layout === 'card';
  const { question, say, main, foot } = view;
  const asked = say ?? question;
  const top = topBack(view.title, view.parts === undefined ? { menu: view.menu } : { parts: view.parts, menu: view.menu });
  const named: Foot = !card && say !== undefined && foot.is === 'box' ? { ...foot, label: say } : foot;
  const next = held === null;
  const scroll = useRef<HTMLDivElement>(null);
  const low = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const area = scroll.current;
    const box = boxIn(low.current);
    if (area === null || box === null || held === null) return undefined;
    // The box stands at the bottom now. The history gives up as much room as it has to go up
    const room = area.getBoundingClientRect().height - (box.getBoundingClientRect().top - held);
    area.style.flex = `0 1000 ${String(Math.max(0, room))}px`;
    return () => { area.style.flex = ''; };
  }, [held, view.notice]);
  return (
    <>
      <Header top={top} act={act} />
      {main === undefined || (!next && !card) ? null : (
        <button type="button" className="fold" aria-expanded={view.main_open} data-ui="fold" onClick={() => { act({ do: 'fold', open: !view.main_open }); }}>
          <span>{main}</span>
          <Icon name={view.main_open ? 'shut' : 'open'} small />
        </button>
      )}
      {card || question === undefined ? null : (
        <div className={next ? 'pinned' : 'pinned held'} tabIndex={question.length > 170 ? 0 : undefined}>
          <Ask q={question} next={next} kind={view.kind} code={view.code} />
        </div>
      )}
      <div ref={scroll} className="scroll" tabIndex={-1}>
        {view.head === undefined ? null : <OneBlock of={view.head} act={act} look={look} />}
        {view.turns.length === 0 ? null : <Past turns={view.turns} act={act} push={card && !look.wide} />}
      </div>
      <div ref={low} className={next ? 'foot' : 'foot held'}>
        {message(view, act)}
        {view.notice === undefined ? null : <Note of={view.notice} act={act} />}
        {card && asked !== undefined ? (
          <div className="card" data-ui="card">
            <Ask q={asked} next={next} kind={view.kind} code={view.code} />
            <Bottom foot={named} free={false} act={act} />
          </div>
        ) : <Bottom foot={named} free act={act} />}
      </div>
    </>
  );
}

function Other({ view, look, act }: Shown<PageView>): ReactNode {
  const { top, body, foot } = view;
  const search = foot?.is === 'find' ? foot : undefined;
  const above = look.wide ? search : undefined;
  // On Now the box stands on top with the rest, also when there is nothing to suggest
  const high = view.tab === 'now' && foot !== undefined && foot.is !== 'find' ? foot : undefined;
  // On a wide screen the search follows the name of the page. -1: there is none, so the search stands on top of the page
  const after = above === undefined ? -1 : body.findIndex((each) => each.is === 'title' || each.is === 'head');
  const blocks = (
    <>
      <Blocks kids={body.slice(0, after + 1)} act={act} look={look} />
      {above === undefined || after < 0 ? null : <Find foot={above} act={act} />}
      <Blocks kids={body.slice(after + 1)} act={act} look={look} />
      {high === undefined ? null : <div className="block"><Low foot={high} free act={act} /></div>}
    </>
  );
  return (
    <>
      {above === undefined || after >= 0 ? null : <Find foot={above} act={act}>{message(view, act)}</Find>}
      {top === undefined ? null : <Header top={top} act={act} />}
      {view.still === true ? blocks : <div className="scroll" tabIndex={-1}>{blocks}</div>}
      {foot === undefined || high !== undefined || (above !== undefined && after >= 0) ? message(view, act) : null}
      {foot === undefined || high !== undefined || foot.is === 'find' ? null : (
        <div className="foot">
          {message(view, act)}
          <Low foot={foot} free act={act} focus={view.id === 'ask'} />
        </div>
      )}
      {search === undefined || look.wide ? null : <Find foot={search} act={act}>{message(view, act)}</Find>}
    </>
  );
}

/** A page that names no icon makes the browser ask for /favicon.ico, which doesn't exist. index.html names one, states.html doesn't */
function nameIcon(): void {
  if (document.querySelector('link[rel="icon"]') !== null) return;
  const link = document.createElement('link');
  link.rel = 'icon';
  link.href = './page-icon.svg';
  document.head.append(link);
}

export function Screen({ view, look, act }: Shown<View>): ReactNode {
  // Before the first picture, so that it is there when the browser looks for an icon
  useLayoutEffect(nameIcon, []);
  const layout = THEMES[look.theme].layout;
  const tab = view.is === 'now' ? 'now' : view.is === 'page' ? view.tab : undefined;
  const bar = tab !== undefined || look.wide ? <Bar here={tab ?? 'now'} act={act} /> : null;
  const heading = unseen(view, layout);

  // A new page begins at its top, a new reply is in view, and typing moves nothing
  const main = useRef<HTMLElement>(null);
  // The first letter on Now opens the lesson. What was held there is let go with the next question, the answer on its way, or another page
  const [held, setHeld] = useState<number | null>(null);
  const stage = view.is === 'lesson' ? [view.key, view.question, view.foot.is, view.turns.length].join(' ') : view.is;
  const [before, setBefore] = useState(stage);
  if (stage !== before) {
    setBefore(stage);
    if (before !== 'now') setHeld(null);
  }
  // Without the keyboard there is room for the lesson as it always stands
  useEffect(() => {
    const room = window.visualViewport;
    if (held === null || room === null) return undefined;
    const closed = (): void => { if (document.documentElement.dataset['typing'] === undefined) setHeld(null); };
    room.addEventListener('resize', closed);
    return () => { room.removeEventListener('resize', closed); };
  }, [held]);
  const toEnd = layout === 'card' && view.is === 'lesson' && view.turns.length > 0;
  const bottom = view.is !== 'lesson' ? '' : view.foot.is === 'box' ? view.foot.is + ' ' + view.foot.key : view.foot.is;
  useLayoutEffect(() => {
    const scroll = main.current?.querySelector('.scroll');
    if (scroll !== null && scroll !== undefined) scroll.scrollTop = toEnd ? scroll.scrollHeight : 0;
  }, [view.key, toEnd, bottom]);

  return (
    <>
      <div className="app" data-screen={view.id} inert={view.over !== undefined}>
        <a className="skip" href="#page">{t('nav.skip')}</a>
        {look.wide ? bar : null}
        <main ref={main} className={look.wide && tab === undefined ? 'page short' : 'page'} id="page" tabIndex={-1}>
          {heading === null ? null : <h1 className="unseen">{heading}</h1>}
          {view.is === 'now' ? <Now view={view} look={look} act={act} hold={() => { setHeld(boxIn(main.current)?.getBoundingClientRect().top ?? null); }} />
            : view.is === 'lesson' ? <Lesson view={view} look={look} act={act} held={held} />
              : <Other view={view} look={look} act={act} />}
        </main>
        {look.wide ? null : bar}
      </div>
      {view.over === undefined ? null : <SheetView of={view.over} act={act} look={look} />}
    </>
  );
}
