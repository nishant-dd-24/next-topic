// A made-up laptop: a real Git, a private repository on disk and a phone that writes into it. Part of the plan: never change this file.
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import starterData from '../../data/starter.json';
import type { ListFile } from '../../src/core/types.ts';
import { writeOrder, writeTopicFile } from '../../src/core/topicfile.ts';
import type { Desk } from '../../tools/laptop/look.ts';
import { FakeClock } from './device.ts';

export class Laptop {
  readonly root = mkdtempSync(join(tmpdir(), 'laptop-'));
  readonly data = join(this.root, 'data');
  readonly phone = join(this.root, 'phone');
  readonly memory = join(this.root, 'memory');
  readonly clock = new FakeClock(Date.UTC(2026, 11, 28, 4, 0, 0)); // 09:30 in India
  printed: string[] = [];
  asked: { question: string; answers: readonly string[] }[] = [];
  /** What the person answers, one after the other */
  replies: string[] = [];
  onPrint: ((text: string) => void) | null = null;
  confirmed: unknown = { 'start.net.loading': { on: '2026-12-20', due: '2027-01-03', met: true } };

  constructor(template = Laptop.#empty()) {
    cpSync(template, this.root, { recursive: true });
    process.env['GIT_CONFIG_GLOBAL'] = join(this.root, 'gitconfig');
    process.env['GIT_CONFIG_NOSYSTEM'] = '1';
  }
  /** Made once for each test file and copied for each test, because starting Git takes long */
  static #made: { empty: string | null; started: string | null } = { empty: null, started: null };
  static #empty(): string {
    if (Laptop.#made.empty !== null) return Laptop.#made.empty;
    const root = mkdtempSync(join(tmpdir(), 'laptop-new-'));
    Laptop.#made.empty = root;
    process.on('exit', () => { for (const folder of Object.values(Laptop.#made)) if (folder !== null) rmSync(folder, { recursive: true, force: true }); });
    const git = (where: string, ...args: string[]) => execFileSync('git', args, { cwd: join(root, where), env: { ...process.env, GIT_CONFIG_GLOBAL: join(root, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    writeFileSync(join(root, 'gitconfig'), '[user]\nname = Test\nemail = 1+test@users.noreply.github.com\n[init]\ndefaultBranch = main\n[core]\nautocrlf = false\n');
    for (const folder of ['remote.git', 'phone', 'memory']) mkdirSync(join(root, folder));
    git('remote.git', 'init', '-q', '--bare', '--template=');
    git('phone', 'init', '-q', '--template=');
    git('phone', 'remote', 'add', 'origin', '../remote.git');
    writeFileSync(join(root, 'phone/README.md'), 'Data of Next Topic.\n');
    git('phone', 'add', '-A');
    git('phone', 'commit', '-q', '-m', 'start');
    git('phone', 'push', '-q', 'origin', 'HEAD:main');
    git('.', 'clone', '-q', '--template=', 'remote.git', 'data');
    git('data', 'remote', 'set-url', 'origin', '../remote.git');
    mkdirSync(join(root, 'data/.git/hooks'));
    writeFileSync(join(root, 'index.tsv'), [
      'id\tkind\ttitle\tlevel\ttarget\tneeds\trelated\tpath\tpage', 'net\tdomain\tNetworks\t\t\t\t\tx\t', 'net.dns\tsubject\tNames\t\t\t\t\tx\t',
      'net.dns.lookup\ttopic\tName lookup\tfoundational\t3\t\t\tx\t', 'net.dns.caching\ttopic\tDNS caching\tfoundational\t3\tnet.dns.lookup\t\tx\t', ''].join('\n'));
    return root;
  }
  /** A laptop whose list/ holds the three topics of the app and is published. For the steps before begin exists */
  static started(): Laptop {
    if (Laptop.#made.started === null) {
      const laptop = new Laptop();
      laptop.#start();
      Laptop.#made.started = laptop.root;
    }
    return new Laptop(Laptop.#made.started);
  }
  #start(): void {
    const starter = starterData as ListFile;
    const data = (name: string) => readFileSync('data/' + name, 'utf8');
    for (const name of ['rules.txt', 'draft.txt', 'look.txt', 'try-the-tutor.json', 'try-the-checker.json']) this.write('list/' + name, data(name));
    this.write('list/settled.json', '{"v":1,"settled":[]}\n');
    this.write('list/syllabus.json', '{"v":1,"topics":[]}\n');
    this.write('list/app.json', JSON.stringify({ ...starter, built: '2026-12-27T09:00:00+05:30' }) + '\n');
    this.write('list/order.txt', writeOrder(starter.order));
    for (const topic of starter.topics) this.write(`list/topics/${topic.id}.md`, writeTopicFile({ topic, source: '2026-12-27, comes with the app', formerly: null }));
    this.commit('list: start');
  }
  /** Commits what stands in list/, sends it and remembers it, as publish does */
  commit(message = 'list: changed'): string {
    this.git(this.data, 'add', '--', 'list');
    this.git(this.data, 'commit', '-q', '-m', message);
    this.git(this.data, 'push', '-q', 'origin', 'HEAD:main');
    const commit = this.remoteHead();
    writeFileSync(join(this.memory, 'published.json'), JSON.stringify({ commit, pending: null }));
    return commit;
  }
  get remembered(): unknown { return JSON.parse(readFileSync(join(this.memory, 'published.json'), 'utf8')) as unknown; }
  git(where: string, ...args: string[]): string {
    return execFileSync('git', args, { cwd: where, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  }
  get desk(): Desk {
    return {
      settings: { data: this.data, syllabus: join(this.root, 'index.tsv'), dates: [process.execPath, '-e', `console.log(${JSON.stringify(JSON.stringify(this.confirmed))})`] },
      memory: this.memory, clock: this.clock,
      print: (text) => { this.printed.push(text); this.onPrint?.(text); },
      choose: (question, answers) => {
        this.asked.push({ question, answers });
        const reply = this.replies.shift();
        if (reply === undefined || !answers.includes(reply)) throw new Error('no answer prepared for: ' + question);
        return Promise.resolve(reply);
      },
    };
  }
  /** The phone writes files and pushes. null deletes one. */
  push(files: Record<string, string | null>, message = 'phone: files', more: { mode?: number; link?: string } = {}): void {
    if (existsSync(join(this.phone, 'README.md'))) this.git(this.phone, 'pull', '-q', '--ff-only', 'origin', 'main');
    for (const [path, text] of Object.entries(files)) {
      const full = join(this.phone, path);
      if (text === null) { rmSync(full); continue; }
      mkdirSync(dirname(full), { recursive: true });
      if (more.link !== undefined) symlinkSync(more.link, full);
      else writeFileSync(full, text);
      if (more.mode !== undefined) chmodSync(full, more.mode);
    }
    this.git(this.phone, 'add', '-A');
    this.git(this.phone, 'commit', '-q', '-m', message);
    this.git(this.phone, 'push', '-q', 'origin', 'HEAD:main');
  }
  remoteHead = (): string => this.git(join(this.root, 'remote.git'), 'rev-parse', 'main').trim();
  /** A file as it stands on GitHub */
  remote = (path: string): string => this.git(join(this.root, 'remote.git'), 'show', 'main:' + path);
  read = (path: string): string => readFileSync(join(this.data, path), 'utf8');
  write = (path: string, text: string): void => { mkdirSync(dirname(join(this.data, path)), { recursive: true }); writeFileSync(join(this.data, path), text); };
  delete = (path: string): void => { rmSync(join(this.data, path)); };
  names = (path: string): string[] => (existsSync(join(this.data, path)) ? readdirSync(join(this.data, path)) : []);
  get text(): string { return this.printed.join('\n'); }
  remove(): void { rmSync(this.root, { recursive: true, force: true }); }
}
