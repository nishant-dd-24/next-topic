import { Fragment, useLayoutEffect, useRef } from 'react';
import type { CSSProperties, PointerEvent, ReactNode, RefObject } from 'react';
import type { Act, Action, Block, Box, Button, Foot, GroupRow, IconName, Look, Marks, Notice, Said, Sheet, Toast, Top, Turn, Under } from './blocks.ts';
import { ICONS } from './generated.ts';
import { t } from './t.ts';

export interface Can { act: (what: Act) => void }
type Do = Can['act'];
type RowOf<K extends GroupRow['is']> = Extract<GroupRow, { is: K }>;
type BlockOf<K extends Block['is']> = Extract<Block, { is: K }>;

export function Icon({ name, small = false }: { name: IconName; small?: boolean }): ReactNode {
  const paths: readonly string[] = ICONS[name];
  return (
    <svg className={small ? 'icon small' : 'icon'} viewBox="0 0 24 24" aria-hidden="true">
      {paths.map((path) => (path.startsWith('!') ? <path key={path} className="solid" d={path.slice(1)} /> : <path key={path} d={path} />))}
    </svg>
  );
}

const MARK_WORDS: Readonly<Partial<Record<string, string>>> = { f: t('drawn.f'), h: t('drawn.h'), o: t('drawn.o'), e: t('drawn.e'), s: t('drawn.s') };

export function Parts({ marks }: { marks: Marks }): ReactNode {
  const letters = Array.from(marks, (mark) => mark);
  const list = letters.map((mark) => MARK_WORDS[mark] ?? mark).join(', ');
  return (
    <span className={letters.length > 6 ? 'parts many' : 'parts'} role="img" aria-label={t('drawn.parts', { n: letters.length, list })} data-ui="parts">
      {letters.map((mark, index) => <i key={index} className={mark} />)}
    </span>
  );
}

export function Btn({ of, act }: { of: Button; act: Do }): ReactNode {
  const off = of.off === true;
  return (
    <button type="button" className="btn" data-ui="main" aria-disabled={off ? 'true' : undefined} onClick={off ? undefined : () => { act(of.go); }}>
      {of.label}
    </button>
  );
}

export function ActLink({ of, act }: { of: Action; act: Do }): ReactNode {
  return (
    <button type="button" className="act" title={of.title} onClick={() => { act(of.go); }}>
      {of.label}
      {of.small === undefined ? null : <small>{of.small}</small>}
    </button>
  );
}

export function Round({ name, label, onClick }: { name: IconName; label: string; onClick: () => void }): ReactNode {
  return (
    <button type="button" className="round" aria-label={label} onClick={onClick}>
      <Icon name={name} />
    </button>
  );
}

function HeaderParts({ marks }: { marks: Marks | undefined }): ReactNode {
  return marks === undefined || marks === '' ? null : <Parts marks={marks} />;
}

export function Header({ top, act }: { top: Top; act: Do }): ReactNode {
  const menu = top.menu;
  const more = menu === undefined ? null : <Round name="more" label={t('do.menu')} onClick={() => { act(menu); }} />;
  if (top.is === 'open') {
    return (
      <header className="top">
        <p className="name">{top.name}</p>
        <HeaderParts marks={top.parts} />
        {more}
      </header>
    );
  }
  return (
    <header className="top back">
      <Round name="back" label={t('do.back')} onClick={() => { act({ do: 'back' }); }} />
      <div className="centre">
        <HeaderParts marks={top.parts} />
        <h1>{top.title}</h1>
      </div>
      {more ?? <span className="hold" />}
    </header>
  );
}

function Second({ b }: { b: Under }): ReactNode {
  if (typeof b === 'string') return <span className="b">{b}</span>;
  if ('said' in b) return <span className="b said">{b.said}</span>;
  if ('problem' in b) {
    return (
      <span className="b problem">
        <Icon name="warn" />
        <span>{b.problem}</span>
      </span>
    );
  }
  return <span className="b">{b.lines.map((line, index) => <span key={index} className="a-line">{line}</span>)}</span>;
}

/** The two lines of a row */
function Words({ a, b, id }: { a: string; b?: Under | undefined; id?: string }): ReactNode {
  return (
    <span className="text" id={id}>
      <span className="a">{a}</span>
      {b === undefined ? null : <Second b={b} />}
    </span>
  );
}

function Plain({ row, act }: { row: RowOf<'row'>; act: Do }): ReactNode {
  const { go, end } = row;
  const names = row.kind === undefined ? 'row' : 'row ' + row.kind;
  const inside = (
    <>
      <Words a={row.a} b={row.b} />
      {end === undefined ? null : 'parts' in end ? <Parts marks={end.parts} /> : <ActLink of={end} act={act} />}
      {go === undefined || end !== undefined || row.chev === false ? null : <span className="go"><Icon name="go" small /></span>}
    </>
  );
  if (go === undefined) return <div className={names}>{inside}</div>;
  return <button type="button" className={names} onClick={() => { act(go); }}>{inside}</button>;
}

/** The place of a pointer: how many of the other rows have their middle above it. own: the number of this row */
function placeOf(handle: Element, y: number): { own: number; place: number } | null {
  const mine = handle.closest('li');
  const list = mine?.parentElement;
  if (mine === null || list === null || list === undefined) return null;
  const rows = Array.from(list.children);
  const above = rows.filter((each) => {
    if (each === mine) return false;
    const box = each.getBoundingClientRect();
    return box.top + box.height / 2 < y;
  });
  return { own: rows.indexOf(mine), place: above.length };
}

function Move({ row, act }: { row: RowOf<'move'>; act: Do }): ReactNode {
  const held = useRef(false);
  const take = (event: PointerEvent<HTMLSpanElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = true;
  };
  const drop = (event: PointerEvent<HTMLSpanElement>): void => {
    if (!held.current) return;
    held.current = false;
    const found = placeOf(event.currentTarget, event.clientY);
    if (found !== null && found.place !== found.own) act({ do: 'drag', topic: row.topic, to: found.place });
  };
  return (
    <div className="row">
      <span className="go" style={{ touchAction: 'none' }} onPointerDown={take} onPointerUp={drop} onPointerCancel={() => { held.current = false; }}>
        <Icon name="drag" />
      </span>
      <Words a={row.a} />
      {row.up === null ? null : <Round name="shut" label={row.up} onClick={() => { act({ do: 'move', topic: row.topic, by: -1 }); }} />}
      {row.down === null ? null : <Round name="open" label={row.down} onClick={() => { act({ do: 'move', topic: row.topic, by: 1 }); }} />}
    </div>
  );
}

function Field({ row, act }: { row: RowOf<'field'>; act: Do }): ReactNode {
  const type = (text: string): void => { act({ do: 'type', field: row.field, text }); };
  return (
    <label className={row.bad === undefined ? 'field' : 'field bad'}>
      <span>{row.label}</span>
      {row.type === 'area'
        ? <textarea rows={2} value={row.v} placeholder={row.ph} onChange={(event) => { type(event.target.value); }} />
        : <input type={row.type} autoComplete="off" value={row.v} placeholder={row.ph} onChange={(event) => { type(event.target.value); }} />}
      {row.bad === undefined ? null : (
        <span className="why">
          <Icon name="warn" />
          <span>{row.bad}</span>
        </span>
      )}
    </label>
  );
}

function Meter({ row }: { row: RowOf<'meter'> }): ReactNode {
  const share = row.limit === 0 ? 100 : Math.min(100, (row.used / row.limit) * 100);
  const over = row.tick !== undefined && share >= row.tick;
  const tick = String(row.tick) + '%';
  return (
    <div className="inside">
      <p className="line">
        {row.head}
        <span className={over ? 'problem' : 'value'}>
          {over ? <Icon name="warn" small /> : null}
          {row.words}
        </span>
      </p>
      <div className={over ? 'meter over' : 'meter'} style={{ '--fill': String(share) + '%', '--tick': tick } as CSSProperties} aria-hidden="true">
        <b />
        {row.tick === undefined ? null : <i />}
      </div>
    </div>
  );
}

export function Row({ row, act }: { row: GroupRow; act: Do }): ReactNode {
  switch (row.is) {
    case 'row':
      return <Plain row={row} act={act} />;
    case 'value':
      return (
        <div className="row slim plain">
          <Words a={row.a} b={row.b} />
          <span className="value">{row.v}</span>
        </div>
      );
    case 'pick':
      return (
        <label className="row pick">
          <input type="radio" name={row.name} checked={row.on} onChange={() => { act(row.go); }} />
          <span className="ring" />
          <Words a={row.a} b={row.b} />
        </label>
      );
    case 'toggle':
      return (
        <div className="row">
          <Words a={row.a} b={row.b} id={row.id + '-l'} />
          <button type="button" className="switch" role="switch" aria-checked={row.on} aria-labelledby={row.id + '-l'} data-small="" onClick={() => { act(row.go); }} />
        </div>
      );
    case 'part':
      return (
        <div className="row">
          <Words a={row.a} b={{ lines: row.lines }} />
          <Parts marks={row.parts} />
        </div>
      );
    case 'note':
      return (
        <button type="button" className="row" onClick={() => { act(row.go); }}>
          <span className="time">{row.time}</span>
          <Words a={row.a} b={row.b} />
        </button>
      );
    case 'no':
      return (
        <div className="row wrap">
          <Words a={row.a} b={{ problem: row.problem }} />
          {row.acts.length === 0 ? null : <span className="acts">{row.acts.map((each, index) => <ActLink key={index} of={each} act={act} />)}</span>}
        </div>
      );
    case 'count':
      return (
        <div className="row plain">
          {'v' in row
            ? (
              <>
                <Words a={row.a} />
                <span className="value">{row.v}</span>
              </>
            )
            : <Words a={row.a} b={row.bad ? { problem: row.b } : row.b} />}
        </div>
      );
    case 'key':
      return (
        <div className="row">
          <Words a={row.a} b={row.b} />
          <ActLink of={row.act} act={act} />
        </div>
      );
    case 'move':
      return <Move row={row} act={act} />;
    case 'field':
      return <Field row={row} act={act} />;
    case 'facts':
      return (
        <div className="inside">
          <dl className="both">
            {row.rows.map(([name, words], index) => (
              <Fragment key={index}>
                <dt>{name}</dt>
                <dd>{words}</dd>
              </Fragment>
            ))}
          </dl>
        </div>
      );
    case 'words':
      return (
        <div className="inside">
          <p className="mine">{row.said}</p>
        </div>
      );
    case 'meter':
      return <Meter row={row} />;
  }
}

// ---- the drawing: boxes in layers, arrows downwards
const WIDE = 336;
const TALL = 40;
const BETWEEN = 34;
const EDGE = 1;
const BOX_PAD = 10;
const MIN_BOX = 64;
const CHAR_WIDTH = 7.4;

/** The names, layer by layer. null: a circle, more than six boxes, or more than three beside each other */
function layers(pairs: [string, string][]): { names: string[]; rows: string[][] } | null {
  const names = [...new Set(pairs.flat())];
  if (names.length > 6) return null;
  const depth = new Map(names.map((name): [string, number] => [name, 0]));
  for (let round = 0; round <= names.length; round += 1) {
    let moved = false;
    for (const [from, to] of pairs) {
      const below = (depth.get(from) ?? 0) + 1;
      if ((depth.get(to) ?? 0) < below) {
        depth.set(to, below);
        moved = true;
      }
    }
    if (!moved) {
      const deepest = Math.max(...depth.values());
      const rows = Array.from({ length: deepest + 1 }, (_, layer) => names.filter((name) => depth.get(name) === layer));
      return rows.some((row) => row.length > 3) ? null : { names, rows };
    }
  }
  return null;
}

export function Drawing({ pairs }: { pairs: [string, string][] }): ReactNode {
  const laid = layers(pairs);
  if (laid === null) {
    return (
      <ul className="points">
        {pairs.map(([a, b], index) => (
          <li key={index}>
            <span>{t('drawn.leads', { a, b })}</span>
          </li>
        ))}
      </ul>
    );
  }
  const { names, rows } = laid;
  const boxes = new Map<string, { x: number; y: number; width: number }>();
  rows.forEach((row, layer) => {
    const slot = WIDE / row.length;
    row.forEach((name, index) => {
      const width = Math.min(slot - BOX_PAD, Math.max(MIN_BOX, name.length * CHAR_WIDTH + 24));
      boxes.set(name, { x: slot * (index + 0.5), y: layer * (TALL + BETWEEN) + EDGE, width });
    });
  });
  const arrow = (from: string, to: string): string => {
    const a = boxes.get(from);
    const b = boxes.get(to);
    if (a === undefined || b === undefined) return '';
    const y1 = a.y + TALL + 3;
    const y2 = b.y - 4;
    return `M${String(a.x)} ${String(y1)}C${String(a.x)} ${String(y1 + 14)} ${String(b.x)} ${String(y2 - 16)} ${String(b.x)} ${String(y2)}M${String(b.x - 4)} ${String(y2 - 5)}L${String(b.x)} ${String(y2)}L${String(b.x + 4)} ${String(y2 - 5)}`;
  };
  const height = rows.length * (TALL + BETWEEN) - BETWEEN + 2 * EDGE;
  return (
    <svg className="drawing" viewBox={`0 0 ${String(WIDE)} ${String(height)}`} role="img" aria-label={pairs.map(([a, b]) => t('drawn.to', { a, b })).join(', ')}>
      {pairs.map(([a, b], index) => <path key={index} d={arrow(a, b)} />)}
      {names.map((name) => {
        const box = boxes.get(name);
        if (box === undefined) return null;
        return (
          <Fragment key={name}>
            <rect x={box.x - box.width / 2} y={box.y} width={box.width} height={TALL} rx={9} />
            <text x={box.x} y={box.y + TALL / 2 + 0.5}>{name}</text>
          </Fragment>
        );
      })}
    </svg>
  );
}

/** Their words, with what the tutor quotes underlined where it is found */
function Mine({ said, quoted }: { said: string; quoted: string | undefined }): ReactNode {
  const at = quoted === undefined || quoted === '' ? -1 : said.toLowerCase().indexOf(quoted.toLowerCase());
  const end = at + (quoted?.length ?? 0);
  return (
    <p className="mine" data-ui="mine">
      <span className="unseen">{t('lesson.yours') + ': '}</span>
      {at < 0 ? said : (
        <>
          {said.slice(0, at)}
          <mark>{said.slice(at, end)}</mark>
          {said.slice(end)}
        </>
      )}
    </p>
  );
}

function Piece({ said, act }: { said: Said; act: Do }): ReactNode {
  switch (said.is) {
    case 'mine':
      return <Mine said={said.said} quoted={said.quoted} />;
    case 'reply':
      return <p className={said.read === true ? 'reply read' : 'reply'}>{said.words}</p>;
    case 'name':
      return <h3 className={said.arrive === true ? 'arrive' : undefined}>{said.words}</h3>;
    case 'points':
      return (
        <ul className="points">
          {said.points.map((point, index) => (
            <li key={index}>
              <span>{point}</span>
            </li>
          ))}
        </ul>
      );
    case 'drawing':
      return <Drawing pairs={said.pairs} />;
    case 'act':
      return <ActLink of={said} act={act} />;
  }
}

export function Past({ turns, act, push = false }: { turns: (Turn | Said)[]; act: Do; push?: boolean }): ReactNode {
  return (
    <div className={push ? 'past push' : 'past'} role="log" aria-label={t('nav.notebook')}>
      {turns.map((one, index) => (one.is === 'turn'
        ? <div key={index} className="turn">{one.kids.map((said, at) => <Piece key={at} said={said} act={act} />)}</div>
        : <Piece key={index} said={one} act={act} />))}
    </div>
  );
}

export function Ask({ q, next = false, kind, code }: { q: string; next?: boolean; kind?: string | undefined; code?: string | undefined }): ReactNode {
  const names = next ? 'ask next' : q.length > 170 ? 'ask long' : 'ask';
  return (
    <div className={names} data-ui="ask" tabIndex={code !== undefined || q.length > 220 ? 0 : undefined}>
      {kind === undefined ? null : <span className="kind">{kind}</span>}
      {next ? <p>{q}</p> : <h2>{q}</h2>}
      {code === undefined ? null : <pre className="code" tabIndex={0}>{code}</pre>}
    </div>
  );
}

// ---- the two fields that keep the focus when they are replaced
interface Kept { had: boolean }
/** had: the field that just went away had the focus */
const answerFocus: Kept = { had: false };
const findFocus: Kept = { had: false };

function useKeptFocus<E extends HTMLTextAreaElement | HTMLInputElement>(kept: Kept, wanted: boolean): RefObject<E | null> {
  const ref = useRef<E>(null);
  useLayoutEffect(() => {
    const field = ref.current;
    if (field === null) return undefined;
    if (kept.had || wanted) {
      field.focus({ preventScroll: true });
      field.setSelectionRange(field.value.length, field.value.length);
    }
    // Runs while the field is still on the page, so the focus can still be seen
    return () => {
      kept.had = document.activeElement === field;
      setTimeout(() => { kept.had = false; }, 0);
    };
  }, []);
  return ref;
}

function AnswerField({ of, act, focus }: { of: Box; act: Do; focus: boolean }): ReactNode {
  const ref = useKeptFocus<HTMLTextAreaElement>(answerFocus, focus);
  const right = of.right;
  return (
    <textarea
      ref={ref}
      id="answer"
      data-ui="answer"
      rows={1}
      value={of.value}
      placeholder={of.place}
      aria-label={of.label ?? t('lesson.aria')}
      onChange={(event) => { act({ do: 'type', field: of.field, text: event.target.value }); }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || !event.ctrlKey || right === undefined || right.off === true) return;
        event.preventDefault();
        act(right.go);
      }}
    />
  );
}

export function AnswerBox({ of, free, act, focus = false }: { of: Box; free: boolean; act: Do; focus?: boolean }): ReactNode {
  return (
    <div className={free ? 'box free' : 'box'}>
      {of.label === undefined ? null : <label className="label" htmlFor="answer">{of.label}</label>}
      <AnswerField key={of.key} of={of} act={act} focus={focus} />
      {of.note === undefined ? null : <p className={of.calm === true ? 'count calm' : 'count'} role="status">{of.note}</p>}
      {of.left === undefined && of.right === undefined ? null : (
        <div className="tools">
          {of.left === undefined ? null : <ActLink of={of.left} act={act} />}
          {of.right === undefined ? null : <Btn of={of.right} act={act} />}
        </div>
      )}
    </div>
  );
}

export function Choices({ kids, act }: { kids: (Button | Action)[]; act: Do }): ReactNode {
  return (
    <div className="choices">
      {kids.map((kid, index) => (kid.is === 'btn' ? <Btn key={index} of={kid} act={act} /> : <ActLink key={index} of={kid} act={act} />))}
    </div>
  );
}

/** What stands at the bottom, without the room around it */
export function Low({ foot, free, act, focus = false }: { foot: Exclude<Foot, { is: 'find' }>; free: boolean; act: Do; focus?: boolean }): ReactNode {
  switch (foot.is) {
    case 'box':
      return <AnswerBox of={foot} free={free} act={act} focus={focus} />;
    case 'waiting':
      return (
        <div className={free ? 'box free' : 'box'}>
          <div className="waiting" role="status">
            {foot.words}
            {foot.acts.length === 0 ? null : <span>{foot.acts.map((each, index) => <ActLink key={index} of={each} act={act} />)}</span>}
          </div>
        </div>
      );
    case 'choices':
      return <Choices kids={foot.kids} act={act} />;
    case 'judge':
      return (
        <div>
          <Section text={foot.head} />
          <div className="pair">{foot.kids.map((each, index) => <ActLink key={index} of={each} act={act} />)}</div>
        </div>
      );
  }
}

function FindField({ place, value, act }: { place: string; value: string; act: Do }): ReactNode {
  const ref = useKeptFocus<HTMLInputElement>(findFocus, false);
  return (
    <input
      ref={ref}
      type="text"
      data-ui="find"
      autoComplete="off"
      enterKeyHint="search"
      value={value}
      placeholder={place}
      aria-label={place}
      onChange={(event) => { act({ do: 'type', field: 'find', text: event.target.value }); }}
    />
  );
}

export function Find({ foot, act, children }: { foot: Extract<Foot, { is: 'find' }>; act: Do; children?: ReactNode }): ReactNode {
  return (
    <div className="foot">
      {children}
      <div className="box free">
        <FindField place={foot.place} value={foot.value} act={act} />
      </div>
    </div>
  );
}

export function Note({ of, act }: { of: Notice; act: Do }): ReactNode {
  return (
    <div className="notice" role="status" data-ui="notice">
      {of.plain === true ? null : <Icon name="warn" />}
      <p>{of.words}</p>
      {of.acts.length === 0 ? null : <span className="acts">{of.acts.map((each, index) => <ActLink key={index} of={each} act={act} />)}</span>}
    </div>
  );
}

export function Message({ of, act }: { of: Toast; act: Do }): ReactNode {
  return (
    <div className="toast" role="status">
      <p>{of.words}</p>
      {of.act === undefined ? null : <ActLink of={of.act} act={act} />}
    </div>
  );
}

export function Section({ text }: { text: string }): ReactNode {
  return (
    <div className="section">
      <h2>{text}</h2>
    </div>
  );
}

function Title({ of, act }: { of: BlockOf<'title'>; act: Do }): ReactNode {
  return (
    <div className="title-top">
      <div className="title-row">
        <h1 className="title">{of.text}</h1>
        {of.act === undefined ? null : <ActLink of={of.act} act={act} />}
      </div>
      {of.under === undefined ? null : <p className="under">{of.under}</p>}
    </div>
  );
}

function Seg({ of, act }: { of: BlockOf<'seg'>; act: Do }): ReactNode {
  return (
    <div className="seg" role="radiogroup" aria-label={of.label}>
      {of.items.map((item) => (
        <label key={item.v}>
          <input type="radio" name={of.name} checked={item.v === of.on} onChange={() => { act(item.go); }} />
          {item.words}
        </label>
      ))}
    </div>
  );
}

function Tiles({ of, act }: { of: BlockOf<'tiles'>; act: Do }): ReactNode {
  // The small picture of "auto" looks as the app looks now
  const light = of.light === 'auto' ? document.documentElement.dataset['light'] : of.light;
  return (
    <>
      <div className="tiles" role="radiogroup" aria-label={of.label}>
        {of.tiles.map((tile) => (
          <label key={tile.theme} className="tile">
            <input type="radio" name="theme" checked={tile.theme === of.on} onChange={() => { act({ do: 'theme', theme: tile.theme }); }} />
            <span className="mini" data-theme={tile.theme} data-light={light}>
              <span>{of.sample}</span>
              <span className="m-row" />
              <span className="m-box">
                <i />
              </span>
            </span>
            {tile.name}
          </label>
        ))}
      </div>
      <div className="tile-says">
        {of.tiles.map((tile) => (
          <p key={tile.theme} className="hint-text" data-theme={tile.theme} aria-hidden={tile.theme === of.on ? undefined : true}>
            {tile.says}
          </p>
        ))}
      </div>
    </>
  );
}

export function Blocks({ kids, act, look }: { kids: Block[]; act: Do; look: Look }): ReactNode {
  return kids.map((of, index) => <OneBlock key={index} of={of} act={act} look={look} />);
}

export function OneBlock({ of, act, look }: { of: Block; act: Do; look: Look }): ReactNode {
  switch (of.is) {
    case 'notice':
      return <Note of={of} act={act} />;
    case 'title':
      return <Title of={of} act={act} />;
    case 'head':
      return (
        <div className="title-top">
          <h2 className="title">{of.text}</h2>
          {of.under === undefined ? null : <p className="under">{of.under}</p>}
        </div>
      );
    case 'section':
      return <Section text={of.text} />;
    case 'group':
      return (
        <ul className="group">
          {of.rows.map((row, index) => (
            // A moved row keeps its own focus only if it is known by its topic
            <li key={row.is === 'move' ? row.topic : index}>
              <Row row={row} act={act} />
            </li>
          ))}
        </ul>
      );
    case 'says':
      return <p className={of.push === true ? 'hint-text push' : 'hint-text'} role={of.status === true ? 'status' : undefined}>{of.words}</p>;
    case 'empty':
      return (
        <div className="empty">
          <h2>{of.head}</h2>
          {of.words === undefined ? null : <p>{of.words}</p>}
          {of.kids.map((kid, index) => (kid.is === 'btn' ? <Btn key={index} of={kid} act={act} /> : <ActLink key={index} of={kid} act={act} />))}
        </div>
      );
    case 'bones':
      return (
        <div className="group" aria-hidden="true">
          {Array.from({ length: of.count }, (_, index) => (
            <div key={index} className="row">
              <span className="text">
                <i className="bone" />
                <i className="bone" />
              </span>
            </div>
          ))}
        </div>
      );
    case 'choices':
      return <Choices kids={of.kids} act={act} />;
    case 'pair':
      return <div className="pair">{of.kids.map((each, index) => <ActLink key={index} of={each} act={act} />)}</div>;
    case 'seg':
      return <Seg of={of} act={act} />;
    case 'tiles':
      return <Tiles of={of} act={act} />;
    case 'past':
      return <Past turns={of.turns} act={act} />;
    case 'block':
    case 'push':
      return (
        <div className={of.is}>
          <Blocks kids={of.kids} act={act} look={look} />
        </div>
      );
  }
}

/** Takes the focus, keeps it, and gives it back */
export function SheetView({ of, act, look }: { of: Sheet; act: Do; look: Look }): ReactNode {
  const sheet = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const before = document.activeElement;
    sheet.current?.querySelector<HTMLElement>('button, input')?.focus();
    return () => {
      setTimeout(() => {
        if (before instanceof HTMLElement && before.isConnected) before.focus();
      }, 0);
    };
  }, []);
  const close = (): void => { act({ do: 'close' }); };
  return (
    <>
      <div className="veil" onClick={close} />
      <div ref={sheet} className="sheet" role="dialog" aria-modal="true" aria-label={of.head}>
        <div className="top">
          <h2 className="name">{of.head}</h2>
          <Round name="close" label={t('do.close')} onClick={close} />
        </div>
        <div className="inner">
          <Blocks kids={of.kids} act={act} look={look} />
        </div>
        {of.bottom.length === 0 ? null : (
          <div className="bottom">
            <Blocks kids={of.bottom} act={act} look={look} />
          </div>
        )}
      </div>
    </>
  );
}
