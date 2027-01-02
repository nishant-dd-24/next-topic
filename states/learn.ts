// Made-up lessons in every state of the app, for states.html and the checks only. Part of the plan: never change this file.
// They are the samples of the reference (ui/js/states-learn.js), line by line, as data. Nothing in src/ may import them.
import { t } from '../src/ui/t.ts';
import { bare, foot, get, lesson, now, page, pickSheet, S, scroll } from './make.ts';
import type { Sample } from './make.ts';
import type * as B from '../src/ui/blocks.ts';
import * as U from './u.ts';

const F = {
topic: "Paging and page faults",
fork: "A process using 4 GB calls fork, and the call returns at once. Why were 4 GB not copied, and what happens when one of the two later writes to a page?",
forkFollow: "The child writes to one of the pages. What must not happen to the parent?",
forkHint: "How could the kernel notice the first write to a shared page?",
exec: "The child calls exec straight away. How much of the memory gets copied?",
a1: "the child gets the same pages as the parent",
a2: "it should not see the change, so it needs its own copy",
a3: "the kernel marks the pages read-only, so the write faults and only then that one page is copied",
exp: "Both processes point at the same pages, and the kernel marks those pages read-only. The first write causes a page fault. The kernel then copies that one page, gives the copy to the writer and lets the write go on. Pages nobody writes to are never copied.",
switchQ: "Two threads of one process switch, then two processes switch. Which costs more, and what makes the difference?",
dnsQ: "You change where a name points, but a friend still reaches the old server an hour later. Who told them, and why did nobody correct it?",
codeQ: "Both threads run this 1,000 times. Why can the result be below 2,000?",
code: "int counter = 0;\n\nvoid *work(void *arg) {\n    for (int i = 0; i < 1000; i++)\n        counter++;   // no lock\n    return NULL;\n}",
long: "A web server written with one thread for each connection holds 10,000 idle connections, and each thread has a stack of 8 MB reserved. The machine has 16 GB of memory and is nowhere near full. Explain why the reserved stacks don't use up the memory, what would have to happen for one of them to cost real memory, and why the design still gets slow long before the memory runs out.",
};
const Hint = (typed?: string): B.Action => U.act(t("lesson.hint"), "lesson.hint", typed ? undefined : t("practise.shakyWhy"), typed ? {} : { title: t("lesson.hintEffect") });
const Explain = () => U.act(t("lesson.explain"), "lesson.explained");
const Check = () => U.btn(t("lesson.check"), "lesson.thinking");
const box = (o: Parameters<typeof U.box>[0] = {}): B.Box => U.box({ ...o, left: o.left === undefined ? Hint(o.value) : o.left, right: o.value ? o.right ?? Check() : null });
type Talk = Parameters<typeof lesson>[0];
const talk = (o: Partial<Talk> & { box: B.Foot }): Talk => ({ state: "fho", part: t("lesson.part", { n: 3, all: 3 }), main: F.fork, ...o });
const missed = (): B.Turn => U.turn(U.mine(F.a1, "the same pages"), U.reply("Not yet. “The same pages” covers the call, not the write."));
const sent = (a = F.a2): B.Turn => U.turn(U.mine(a));

/* ---------- Now ---------- */
const two = (a: string, b: string): { name: string; why: string } => ({ name: a, why: b });
const others = (): { name: string; why: string }[] => [two("Context switching", t("why.help", { day: "Tuesday" })), two("How DNS caching works", t("why.newOwn", { day: "Friday" }))];
type Now = Parameters<typeof now>[0];
const open = (o: Partial<Now> = {}): Sample => now({ name: F.topic, state: "fho", q: F.fork, why: t("now.wrote", { when: "Yesterday", text: F.a1 }), others: others(), box: box({ left: null }), ...o });
S("now.open", "An open question from yesterday, with two others", () => open());
S("now.tapped", "The answer box is tapped and the keyboard opens. Question and box stay where they were", () => open({ kb: true }));
S("now.typing", "The first letter turns the page into the lesson", () => lesson(talk({ q: F.fork, main: null, kb: true, box: box({ value: "the pages are shared until" }), turns: [] })));
S("now.due", "Nothing open: a topic that is due", () => now({ name: "Context switching", state: "fhf", q: F.switchQ, why: t("why.help", { day: "Tuesday" }), box: box({ left: null }), others: [two("Signals and signal handlers", `${t("why.dueToday")}. ${t("why.gotIt", { day: "x" }).split(". ")[1] ?? ""}`), two("How DNS caching works", t("why.newOwn", { day: "Friday" }))] }));
S("now.new", "A new topic", () => now({ name: "How DNS caching works", state: "eee", q: F.dnsQ, why: `${t("why.newOwn", { day: "Friday" })} ${t("why.unchecked")}`, box: box({ left: null }), others: others().slice(0, 1).concat(two("Sockets and file descriptors", t("why.newNext", { subject: "networking" }))) }));
S("now.first", "First opening: three starter topics, nothing connected", () => now({ name: "What an address means", state: "ee", q: "Two programs print the same memory address, and each finds a different number there. How can both be right?", why: t("now.starter"), notice: U.plainNotice(t("notice.connect"), U.act(t("notice.connectDo"), "settings.connect")), box: box({ left: null }), others: [two("Why a cache can be wrong", t("why.newNext", { subject: "how computers work" })), two("What a lock protects", t("why.newNext", { subject: "how computers work" }))] }));
S("now.back", "Back after more than 14 days: the easiest topic first", () => now({ name: "Signals and signal handlers", state: "ffff", q: "A handler interrupts a call to malloc and calls malloc itself. What can go wrong?", why: t("why.easiest"), box: box({ left: null }), others: [two("Sockets and file descriptors", t("why.newNext", { subject: "networking" })), two("How DNS caching works", t("why.newOwn", { day: "12 December" }))] }));
S("now.quick", "Three or more topics are due: a quick check is offered", () => open({ quick: true }));
S("now.offline", "No signal", () => open({ notice: U.notice(t("notice.offline")), box: box({ left: U.act(t("now.practise"), "practise.ask") }) }));
S("now.limit", "The month's money is used and no free model is left", () => open({ notice: U.notice(t("lesson.limit", { sum: "₹500" })), box: U.box({ left: U.act(t("now.practise"), "practise.ask"), right: U.btn(t("lesson.otherApp"), "chat.opened") }) }));
S("now.correction", "A second model disagrees with a reply", () => open({ notice: U.notice(t("notice.correction", { when: "this morning" }), U.act(t("notice.seeIt"), "fix.accepted")) }));
S("now.corrections", "Several corrections", () => open({ notice: U.notice(t("notice.corrections", { n: 3, when: "yesterday" }), U.act(t("notice.seeThem"), "fix.list")) }));
S("now.unsent", "Answers can't be sent for days", () => open({ notice: U.notice(t("notice.unsent", { day: "Friday" }), U.act(t("do.tryNow"), "now.open")) }));
S("now.notloaded", "Lessons from the laptop aren't here yet", () => open({ notice: U.notice(t("notice.notLoaded", { n: 3 }), U.act(t("do.tryNow"), "now.open")) }));
S("now.token", "The GitHub token ends within 7 days", () => open({ notice: U.notice(t("notice.token", { date: "3 January" }), U.act(t("notice.tokenDo"), "settings.token")) }));
S("now.refused", "GitHub refuses the token", () => open({ notice: U.notice(t("notice.refused", { n: 3 }), U.act(t("notice.tokenDo"), "settings.token")) }));
S("now.keys", "Android can't open the stored keys any more", () => open({ notice: U.notice(t("notice.keys"), U.act(t("notice.keysDo"), "settings.connect")) }));
S("now.newer", "The other device runs a newer version", () => open({ notice: U.notice(t("notice.newer")) }));
S("now.newdevice", "A new device loads the list first and suggests nothing", () => page("now", U.topOpen("", null), U.empty(t("now.loading"), t("now.loadingWhy")), U.bones(3)));
S("now.empty", "The list is empty", () => page("now", U.topOpen("", null), scroll(U.empty(t("now.empty"), t("now.emptyWhy"), U.btn(t("do.add"), "topics.search"))), foot(U.box({ place: t("ask.box"), field: "answer" }))));
S("now.done", "The list has topics, but none is suggested today", () => page("now", U.topOpen("", null), scroll(U.empty(t("now.noOthers"), undefined, U.btn(t("do.add"), "topics.search"))), foot(U.box({ place: t("ask.box"), field: "answer" }))));
S("now.start", "A topic of their own without a question yet: a button stands in place of the box", () => now({ name: "How DNS caching works", why: t("why.newOwn", { day: "Friday" }), box: U.choices(U.btn(t("topic.start"), "lesson.first")), others: others() }));
S("now.noothers", "All candidates for today were shown", () => open({ others: null }));
S("now.long", "Long names, a long question and a long answer", () => now({ name: "Why threads with their own stacks don't use up the memory, but still make a server slow", state: "fhoeeees", q: F.long, why: t("now.wrote", { when: "On 14 December", text: "the stack is only reserved, not used. Pages come in when the thread really touches them, I think, so 10,000 stacks are only a promise" }), box: box({ left: null }), others: [two("Pneumonoultramicroscopicsilicovolcanoconiosis_and_other_names_without_a_space", t("why.newOpen", { topic: "Why threads with their own stacks don't use up the memory" })), two("DNS", t("why.dueToday"))] }));
S("now.reasons", "Every reason line, one below the other. Not a screen of the app", () => bare(U.topBack({ title: "Reason lines" }), scroll(U.group((["help", "explained", "shaky", "alone", "gotIt", "distrusted", "laptop"] as const).map((k) => U.row("Context switching", t(`why.${k}`, { day: k === "alone" ? "14 December" : "Tuesday" }))), U.row("Context switching", t("why.twice", { topic: "page tables" })), U.row("Context switching", t("why.twiceAlone")), (["corrected", "badKey", "easiest", "dueToday"] as const).map((k) => U.row("Context switching", t(`why.${k}`))), (["newKnown", "newUnknown", "newOpen"] as const).map((k) => U.row("Swapping", t(`why.${k}`, { topic: "page tables" }))), U.row("Swapping", t("why.newNext", { subject: "virtual memory" })), U.row("How DNS caching works", `${t("why.newOwn", { day: "Friday" })} ${t("why.unchecked")}`)))));
S("now.menu", "The menu on Now", () => ({ ...open(), over: U.sheet(t("do.menu"), U.group(U.row(t("menu.practise"), null, { go: "practise.ask", kind: "slim plain" }), U.row(t("menu.paste"), null, { go: "chat.read", kind: "slim plain" }), U.row(t("menu.other"), null, { go: "chat.opened", kind: "slim plain" }), U.toggle(t("menu.daylight"), null, false, "sw-day"))) }));

/* ---------- Ask something else ---------- */
S("ask.empty", "The box for any question", () => ({ kb: true, ...bare(U.topBack({ title: t("ask.title") }), scroll(), foot(U.box({ place: t("ask.box"), field: "answer" }))) }));
S("ask.typing", "Asking, with the keyboard open", () => ({ kb: true, ...bare(U.topBack({ title: t("ask.title") }), scroll(), foot(U.box({ place: t("ask.box"), value: "why is /tmp empty after a restart", right: U.btn(t("ask.send"), "ask.reply") }))) }));
S("ask.reply", "A short lesson follows, and one tap keeps it as a topic", () => lesson({ part: t("ask.title"), q: "What would it cost to keep those files over a restart?", turns: [U.turn(U.mine("why is /tmp empty after a restart"), U.reply("On many systems /tmp lives in memory, or a job clears it at boot. Programs may only put things there that they can lose.", true))], box: box({ left: U.act(t("ask.keep"), "ask.kept") }) }));
S("ask.kept", "Kept as a topic", (look) => ({ ...get("ask.reply", look), toast: U.toast(t("ask.kept"), t("do.undo"), "ask.reply") }));

/* ---------- Lesson ---------- */
S("lesson.first", "A fresh question", () => lesson(talk({ q: F.fork, main: null, box: box() })));
S("lesson.typing", "Answering, with the keyboard open", () => lesson(talk({ q: F.forkFollow, kb: true, turns: [missed()], box: box({ value: F.a2 }) })));
S("lesson.thinking", "The answer is on its way", () => lesson(talk({ q: F.forkFollow, turns: [missed(), sent()], box: U.waiting(t("lesson.thinking", { n: 6 })) })));
S("lesson.slow", "No reply after 20 seconds", () => lesson(talk({ q: F.forkFollow, turns: [sent()], box: U.waiting(t("lesson.thinkingLong", { n: 21 }), U.act(t("lesson.wait"), "lesson.thinking"), U.act(t("lesson.change"), "lesson.model")) })));
const failed = (words: string): Sample => lesson(talk({ q: F.forkFollow, notice: U.notice(words), box: U.box({ value: F.a2, left: U.act(t("lesson.change"), "lesson.model"), right: U.btn(t("lesson.askAgain"), "lesson.thinking") }) }));
/** Nobody can answer: the box stays, and the line below it says why */
const alone = (note: string, o: Parameters<typeof U.box>[0] = {}): Sample => lesson(talk({ q: F.forkFollow, box: U.box({ value: F.a2, left: U.act(t("lesson.practiseInstead"), "practise.ask"), right: U.btn(t("lesson.otherApp"), "chat.opened"), note, calm: true, ...o }) }));
S("lesson.late", "No reply after 90 seconds", () => failed(t("lesson.gaveUp")));
S("lesson.cutoff", "The reply broke off, was empty or was refused", () => failed(t("lesson.cutOff")));
S("lesson.three", "Three requests without a usable reply", () => failed(t("lesson.three")));
S("lesson.miss", "First miss: one question about the mistake", () => lesson(talk({ q: F.forkFollow, turns: [missed()], box: box() })));
S("lesson.unclear", "The tutor can't tell what one bit means. No try is used", () => lesson(talk({ q: "What do you mean by “it goes to the kernel”?", turns: [U.turn(U.mine("the pages are shared and locked, and then it goes to the kernel", "it goes to the kernel"), U.reply("Shared and locked is right."))], box: box() })));
S("lesson.hint", "Second miss, or Hint", () => lesson(talk({ q: F.forkHint, kind: t("lesson.hintSays"), turns: [U.act(t("lesson.earlierOne"), "lesson.history"), U.turn(U.mine("the parent copies everything when it notices"), U.reply(t("lesson.notYet")))], box: box({ left: Explain() }) })));
S("lesson.objection", "The person objects. The tutor answers, and the question can be skipped", () => lesson(talk({ q: F.fork, main: null, turns: [U.turn(U.mine("this makes no sense, fork does copy the memory"), U.reply("Old systems did copy it. The question is about today's kernels, which return before anything is copied.", true))], box: box({ left: U.act(t("lesson.skip"), "lesson.skipped") }) })));
S("lesson.skipped", "Skipped", (look) => ({ ...get("lesson.changed", look), toast: U.toast(t("lesson.skipped"), t("do.undo"), "lesson.objection") }));
S("lesson.own", "A question of their own. The open question stays", () => lesson(talk({ q: F.fork, main: null, turns: [U.turn(U.mine("what is a page again?"), U.reply("A block of memory, mostly 4 KB. The kernel hands memory out and protects it in pages, never byte by byte.", true))], box: box() })));
S("lesson.right", "Right", () => lesson(talk({ turns: [U.turn(U.mine(F.a3, "only then that one page is copied"), U.reply("Right. The copy waits until somebody writes.", true))], box: U.choices(U.btn(t("lesson.next"), "lesson.changed")) })));
S("lesson.changed", "The same idea in a new case", () => lesson(talk({ q: F.exec, main: null, kind: t("lesson.changed"), box: box() })));
S("lesson.explained", "Third miss, or Explain: an explanation with a drawing, then saying it back", () => lesson(talk({ turns: [U.turn(U.name(t("lesson.works")), U.reply(F.exp, true), U.drawing([["parent", "same page"], ["child", "same page"], ["same page", "page fault"], ["page fault", "copy for the writer"]]))], say: t("lesson.sayBack"), box: box({ left: null, place: t("lesson.sayBackHere") }) })));
S("lesson.partdone", "A part is done, and its name is told", () => lesson(talk({ state: "fhf", main: null, turns: [U.turn(U.mine("almost nothing, exec throws the old pages away"), U.reply("Right. Only pages written before exec were ever copied.", true)), U.turn(U.name(t("lesson.partDone", { part: "Copy-on-write" }), true), U.reply(t("lesson.comesBack", { date: "10 January" })))], box: U.choices(U.btn(t("lesson.finish"), "break.topic"), U.act(t("lesson.more"), "lesson.first")) })));
S("lesson.offline", "No signal: the answer waits", () => alone(t("lesson.saved"), { right: null }));
S("lesson.again", "The app was closed while the answer was on its way", () => lesson(talk({ q: F.forkFollow, turns: [sent()], box: U.waiting(`${t("lesson.again")} ${t("lesson.thinking", { n: 2 })}`) })));
S("lesson.restored", "The app was closed while typing", () => lesson(talk({ q: F.forkHint, kind: t("lesson.hintSays"), turns: [U.turn(U.mine("the parent copies everything when it notices"), U.reply(t("lesson.notYet")))], box: box({ value: "maybe the kernel makes the pages", left: Explain(), note: t("lesson.restored"), calm: true }) })));
S("lesson.other", "Another model has taken over", () => lesson(talk({ q: F.forkFollow, turns: [missed()], notice: U.notice(t("lesson.tookOver", { old: "Ember", new: "Hydrogen" })), box: box() })));
S("lesson.key", "The key was refused, and another model answers", () => lesson(talk({ q: F.forkFollow, turns: [missed()], notice: U.notice(t("lesson.keyRefused", { old: "Ember", new: "Hydrogen" }), U.act(t("lesson.replaceKey"), "settings.aikey")), box: box() })));
S("lesson.level", "The level wasn't accepted", () => lesson(talk({ q: F.forkFollow, turns: [missed()], notice: U.notice(t("lesson.level", { model: "Ember", level: "High" })), box: box() })));
S("lesson.busy", "Too many requests for a moment", () => alone(t("lesson.busy", { model: "Ember", n: 40 }), { left: U.act(t("lesson.change"), "lesson.model"), right: null }));
S("lesson.paid", "The next model costs money: the app asks once a day", () => lesson(talk({ q: F.forkFollow, turns: [sent()], notice: U.notice(t("lesson.paid", { free: "Hydrogen", paid: "Ember", cost: "₹0.08" })), box: U.choices(U.btn(t("lesson.paidYes", { paid: "Ember" }), "lesson.thinking"), U.act(t("lesson.otherApp"), "chat.opened")) })));
S("lesson.limit", "The spending limit is reached", () => alone(t("lesson.limit", { sum: "₹500" })));
S("lesson.none", "No model can answer", () => alone(t("lesson.none", { model: "Hydrogen", time: "13:30" })));
S("lesson.nosignal", "No signal while an answer is typed", () => alone(t("lesson.offline"), { left: Hint(F.a2), right: Check() }));
S("lesson.nokey", "No AI key is saved: what was typed stays, and can be saved as an answer", () => alone(t("lesson.noKey"), { right: Check() }));
S("lesson.badkey", "Every key was refused, and the answer waits", () => alone(t("lesson.badKey")));
S("lesson.nobody", "No model can answer, and no clock ends it", () => alone(t("lesson.nobody"), { value: "" }));
S("lesson.toolong", "More than 2,000 characters", () => lesson(talk({ q: F.forkFollow, kb: true, box: box({ value: `${"The pages stay shared as long as both only read them, and that is why the call can return at once. ".repeat(21)}`, note: t("lesson.tooLong", { n: 79 }) }) })));
S("lesson.notsaved", "The storage refuses the answer", () => lesson(talk({ q: F.forkFollow, turns: [sent()], notice: U.notice(t("lesson.notSaved"), U.act(t("do.copy"), "lesson.notsaved")), box: box({ value: F.a2 }) })));
S("lesson.code", "A question with code", () => lesson({ part: t("lesson.part", { n: 1, all: 4 }), state: "oeee", q: F.codeQ, code: F.code, box: box() }));
S("lesson.long", "A long question, a long answer and a long reply, with the keyboard open", () => lesson({ part: t("lesson.part", { n: 7, all: 8 }), state: "fhffhfoe", q: F.long, kb: true, turns: [U.turn(U.mine(`${F.a3}. ${F.a3}. ${F.a3}`), U.reply(F.exp, true))], box: box({ value: "a stack is only a reserved range of addresses, real pages come with the first touch, so 10,000 idle threads cost a few pages each and the rest is a promise that the machine never has to keep" }) }));
S("lesson.history", "The main question and the earlier answers are unfolded", () => lesson(talk({ q: F.forkFollow, open: true, turns: [U.turn(U.act(t("lesson.earlierHide"), "lesson.miss"), U.mine("because Linux is fast"), U.reply("Not yet. “Fast” says that it is quick, not what it leaves out. What does the kernel not do during the call?")), missed()], box: box() })));
S("lesson.resume", "Back after a few hours, two questions deep", () => lesson(talk({ q: F.forkFollow, head: U.says(t("lesson.resumeHours", { when: "this morning at 08:34" })), turns: [U.act(t("lesson.earlier", { n: 2 }), "lesson.history"), missed()], box: box() })));
S("lesson.marked", "A reply is marked as wrong", (look) => ({ ...get("lesson.miss", look), toast: U.toast(t("lesson.marked"), t("do.undo"), "lesson.miss") }));
S("lesson.menu", "The menu in a lesson", (look) => ({ ...get("lesson.miss", look), over: U.sheet(t("do.menu"), U.group(U.row(t("menu.model"), "Ember, High", { go: "lesson.model", kind: "plain" }), U.row(t("menu.wrong"), null, { go: "lesson.marked", kind: "slim plain" }), U.toggle(t("menu.aloud"), null, false, "sw-aloud"), U.toggle(t("menu.daylight"), null, false, "sw-day"), U.row(t("menu.about"), null, { go: "topic.page", kind: "slim plain" }), U.row(t("menu.other"), null, { go: "chat.opened", kind: "slim plain" }))) }));
S("lesson.model", "Model and level, with wait and cost before a tap", (look) => ({ ...get("lesson.miss", look), over: pickSheet() }));
S("lesson.modelpaused", "The same, with the limit reached and the free replies used up", (look) => ({ ...get("lesson.miss", look), over: pickSheet(true) }));

/* ---------- Break ---------- */
S("break.topic", "A topic is done: saying it back. Nobody marks it", () => lesson({ part: F.topic, state: "fhf", q: t("break.ask"), head: U.empty(t("break.topicDone")), box: U.box({ place: t("lesson.sayBackHere"), left: U.act(t("do.notNow"), "break.ways") }) }));
const ways = (extra?: B.Block): Sample => bare(U.topBack({ title: F.topic, state: "fhf" }), scroll(extra, U.empty(t("break.title"), t("break.sofar", { time: "47 min" })), U.section(t("break.how")), U.group(U.row("Swapping and page replacement", t("break.same", { subject: "virtual memory" }), { go: "lesson.first" }), U.row(t("quick.title"), t("break.quick"), { go: "quick.ask" }), U.row(t("break.stop"), t("break.stopWhy"), { go: "now.due", chev: false }))));
S("break.ways", "After 45 minutes or a finished topic: three ways on", () => ways());
S("break.saved", "The two sentences are saved", () => ({ ...ways(), toast: U.toast(t("break.saved")) }));
S("break.correction", "A correction waits for the break", () => ways(U.notice(t("notice.correction", { when: "this sitting" }), U.act(t("notice.seeIt"), "fix.tutor"))));

/* ---------- Corrections ---------- */
type Fact = [string, string];
const facts = (...rows: Fact[]): B.Block => U.group({ is: "facts", rows });
const fix = (kind: "Accepted" | "Refused" | "Tutor", rows: Fact[], effect: string, buttons: (B.Button | B.Action)[] | null, state?: string): Sample => bare(U.topBack({ title: F.topic }), scroll(U.head(t(`fix.title${kind}`), t("fix.disagree")), facts(...rows), U.says(state ?? effect), buttons && U.choices(...buttons)));
const three = (last: string): (B.Button | B.Action)[] => [U.btn(t("fix.now"), "lesson.first"), U.act(last, "fix.decided"), U.act(t("fix.later"), "now.open")];
const accepted: Fact[] = [[t("fix.asked"), F.exec], [t("fix.you"), "half of it, because the child shares the rest"], [t("fix.tutor", { model: "Ember" }), "Right. The child shares what it doesn't write."], [t("fix.checker", { model: "Hydrogen" }), "The answer doesn't say that exec drops the old pages, so nothing of them is copied."]];
S("fix.accepted", "An accepted answer was not right", () => fix("Accepted", accepted, t("fix.effectAccepted", { date: "30 December" }), three(t("fix.right"))));
S("fix.refused", "A refused answer was right", () => fix("Refused", [[t("fix.asked"), F.switchQ], [t("fix.you"), "two processes, the TLB is useless afterwards"], [t("fix.tutor", { model: "Ember" }), "Not yet. “Useless” leaves out why."], [t("fix.checker", { model: "Hydrogen" }), "The answer names the cause. A new address space makes the TLB entries wrong."]], t("fix.effectRefused"), three(t("fix.count"))));
S("fix.tutor", "The tutor said something wrong", () => fix("Tutor", [[t("fix.tutor", { model: "Ember" }), "The kernel copies the page tables and all pages below 4 KB."], [t("fix.checker", { model: "Hydrogen" }), "It copies the page tables only. No page is copied before somebody writes."]], t("fix.effectTutor", { date: "30 December" }), three(t("fix.right"))));
S("fix.decided", "Already decided", () => fix("Accepted", accepted, "", null, t("fix.decidedYou", { day: "Friday", date: "10 January" })));
S("fix.weekly", "Decided by the weekly step", () => fix("Accepted", accepted, "", null, t("fix.decidedWeek", { day: "Sunday" })));
S("fix.weeklywrong", "Decided by the weekly step: the first reply was wrong", () => fix("Accepted", accepted, "", null, t("fix.decidedWeekWrong", { day: "Sunday" })));
S("fix.weeklyvoid", "Decided by the weekly step: the answer doesn't count", () => fix("Accepted", accepted, "", null, t("fix.decidedWeekVoid", { day: "Sunday" })));
S("fix.list", "Several corrections", () => bare(U.topBack({ title: t("fix.list") }), scroll(U.group(U.row(F.topic, t("fix.titleAccepted"), { go: "fix.accepted" }), U.row("Context switching", t("fix.titleRefused"), { go: "fix.refused" }), U.row(F.topic, t("fix.titleTutor"), { go: "fix.tutor" })))));

/* ---------- Quick check and practice ---------- */
S("quick.ask", "Three questions from topics that are due", () => lesson({ part: t("quick.of", { n: 1, all: 3 }), q: F.switchQ, box: box() }));
S("quick.end", "The quick check is done", () => bare(U.topBack({ title: t("quick.title") }), scroll(U.empty(t("quick.end"), t("quick.endWhy", { n: 3 })), U.group(U.row("Context switching", t("lesson.comesBack", { date: "10 January" }), { end: U.parts("fff") }), U.row("Signals and signal handlers", t("lesson.comesBack", { date: "10 February" }), { end: U.parts("ffff") }), U.row(F.topic, t("lesson.comesBack", { date: "30 December" }), { end: U.parts("fhf") })), U.choices(U.btn(t("lesson.finish"), "now.due")))));
const prac = (o: Partial<Talk> & { box: B.Foot }): Sample => lesson({ part: t("practise.title"), menu: "now.menu", ...o });
const judge = (): B.Foot => U.choices(U.btn(t("practise.show"), "practise.points"), U.act(t("lesson.hint"), "practise.hint"));
S("practise.ask", "From memory, without signal or cost", () => prac({ q: F.switchQ, turns: [U.reply(t("practise.ask"))], box: judge() }));
S("practise.hint", "With the prepared hint", () => prac({ q: F.switchQ, turns: [U.turn(U.name(t("lesson.hintSays")), U.reply("What does the processor remember that belongs to one address space only?", true))], box: U.choices(U.btn(t("practise.show"), "practise.points")) }));
S("practise.points", "The key points, then the person judges", () => prac({ q: F.switchQ, turns: [U.turn(U.name(t("practise.points")), U.points(["A switch between processes changes the address space.", "The TLB then holds wrong entries and starts empty.", "Threads share one address space, so it stays warm."]))], box: { is: "judge", head: t("practise.judge"), kids: [U.act(t("practise.shaky"), "practise.done", t("practise.shakyWhy")), U.act(t("practise.got"), "practise.done", t("practise.gotWhy"))] } }));
S("practise.done", "Judged", (look) => ({ ...get("practise.ask", look), toast: U.toast(t("practise.saved", { date: "10 January" }), t("do.undo"), "practise.points") }));
S("practise.end", "Nothing left on this phone", () => bare(U.topBack({ title: t("practise.title") }), scroll(U.empty(t("practise.end"), t("notice.offline"), U.btn(t("lesson.finish"), "now.offline")))));

/* ---------- Share into the app ---------- */
const share = (o: { name?: string; text?: string; note?: string } = {}): Sample => bare(U.topBack({ title: t("share.title") }), scroll(U.says(t("share.from", { app: "Chrome" })), U.group(U.field("share name", t("share.name"), o.name || "How io_uring avoids system calls"), U.field("share text", t("share.text"), o.text || "https://example.org/io-uring\nRequests go into a ring that program and kernel share, so one call can hand over many.", { area: true })), U.says(o.note || t("share.why")), U.choices(U.btn(t("share.add"), "share.added"), U.act(t("share.notes"), "chat.read"), U.act(t("share.discard"), "now.open"))));
S("share.form", "Something was shared into the app", () => share());
S("share.long", "A very long text was shared", () => share({ text: "A page fault is not an error. It is how the kernel learns that a page is needed. Until then the process holds only a promise, and the page table has no entry for it. ".repeat(9), note: t("share.cut") }));
S("share.added", "Added as a topic", (look) => ({ ...get("topics.list", look), toast: U.toast(t("share.added"), t("do.undo"), "share.form") }));

/* ---------- Another chat app ---------- */
const without = () => [U.section(t("chat.without")), U.group(U.row(t("practise.got"), t("practise.gotWhy"), { go: "now.due", chev: false }), U.row(t("practise.shaky"), t("practise.shakyWhy"), { go: "now.due", chev: false }), U.row(t("chat.didnt"), t("chat.didntWhy"), { go: "now.open", chev: false }))];
const chat = (a: "chat.opened" | "chat.copied", b: "chat.openedWhy" | "chat.copiedWhy", extra?: B.Block): Sample => bare(U.topBack({ title: t("chat.title") }), scroll(U.empty(t(a), t(b)), U.choices(U.btn(t("chat.paste"), "chat.read"), U.act(t("chat.copyAgain"), "chat.copied")), extra, without()));
S("chat.opened", "ChatGPT was opened with the question in it", () => chat("chat.opened", "chat.openedWhy"));
S("chat.copied", "The prompt was copied instead", () => chat("chat.copied", "chat.copiedWhy"));
S("chat.empty", "The clipboard is empty", () => chat("chat.opened", "chat.openedWhy", U.block(U.notice(t("chat.empty")))));
const readRows = () => U.group(U.row(F.a1, t("chat.waiting")), U.row("the kernel marks them and copies one on a write", t("chat.waiting")));
S("chat.read", "Notes with a known code", () => bare(U.topBack({ title: t("chat.paste") }), scroll(U.head(t("chat.read", { n: 2 }), F.topic), readRows(), U.choices(U.btn(t("chat.save"), "chat.saved"), U.act(t("share.discard"), "now.open")))));
S("chat.noend", "The notes break off", () => bare(U.topBack({ title: t("chat.paste") }), scroll(U.notice(t("chat.noEnd")), U.head(t("chat.read", { n: 2 }), F.topic), readRows(), U.choices(U.btn(t("chat.saveRead"), "chat.saved"), U.act(t("share.discard"), "now.open")))));
S("chat.unknown", "The code is unknown", () => bare(U.topBack({ title: t("chat.paste") }), scroll(U.notice(t("chat.unknown")), U.group(U.pick("tp", F.topic, undefined, { on: true }), U.pick("tp", "Context switching"), U.pick("tp", "How DNS caching works")), U.choices(U.btn(t("chat.save"), "chat.saved"), U.act(t("chat.keep"), "chat.saved")))));
S("chat.several", "Several lessons in one text", () => bare(U.topBack({ title: t("chat.paste") }), scroll(U.head(t("chat.several", { n: 3 })), U.group(U.row(F.topic, t("chat.read", { n: 2 })), U.row("Context switching", t("chat.read", { n: 4 })), U.row("How DNS caching works", t("chat.same"))), U.choices(U.btn(t("chat.save"), "chat.saved"), U.act(t("share.discard"), "now.open")))));
S("chat.none", "No notes in the text", () => bare(U.topBack({ title: t("chat.paste") }), scroll(U.empty(t("chat.none"), t("chat.noneWhy")), U.group({ is: "words", said: "Sure! Here is a summary of virtual memory that you can keep." }), U.choices(U.btn(t("chat.keep"), "chat.saved"), U.act(t("share.discard"), "now.open")))));
S("chat.saved", "Notes saved", (look) => ({ ...get("now.due", look), toast: U.toast(t("chat.saved")) }));
/* ---------- Added for texts that had no screen ---------- */
S("lesson.partnext", "A part is done with help, and more parts follow", () => lesson({ part: t("lesson.part", { n: 1, all: 3 }), state: "hee", turns: [U.turn(U.mine("a zero page, until somebody writes"), U.reply("Right. One page of zeros stands in for all of them.", true)), U.turn(U.name(t("lesson.partDoneHelp", { part: "Lazy allocation and zero pages" }), true), U.reply(t("lesson.comesBack", { date: "30 December" })))], box: U.choices(U.btn(t("lesson.nextPart"), "lesson.first")) }));
S("lesson.nearlimit", "Few characters are left", () => lesson(talk({ q: F.forkFollow, kb: true, box: box({ value: "The pages stay shared as long as both only read them, and that is why the call can return at once. ".repeat(19).trim(), note: t("lesson.left", { n: 120 }), calm: true }) })));
S("lesson.answeredby", "The service answered with another model than the chosen one", () => lesson(talk({ q: F.forkFollow, turns: [U.turn(U.mine(F.a1, "the same pages"), U.reply("Not yet. “The same pages” covers the call, not the write."), U.reply(t("models.answered", { model: "Ember 1.0" })))], box: box() })));
S("break.typed", "The two sentences are typed", () => lesson({ part: F.topic, state: "fhf", q: t("break.ask"), kb: true, box: U.box({ place: t("lesson.sayBackHere"), value: "Memory is handed out late, and shared until someone writes. The kernel finds out through faults", left: U.act(t("do.notNow"), "break.ways"), right: U.btn(t("break.save"), "break.saved") }) }));
S("ask.offline", "Asked without signal", () => ({ ...bare(U.topBack({ title: t("ask.title") }), scroll(U.past(sent("why is /tmp empty after a restart"))), foot(U.waiting(t("ask.offline")))) }));
S("lesson.modelnext", "Another model or level, for one reply only", () => lesson(talk({ q: F.forkFollow, turns: [missed()], box: box({ note: t("lesson.nextReply", { model: "Ember", level: "Max" }), calm: true }) })));
S("now.eighty", "80% of the month's money is used. Said once", () => open({ notice: U.notice(t("notice.eighty", { used: "₹412", limit: "₹500" }), U.act(t("notice.eightyDo"), "models.over")) }));