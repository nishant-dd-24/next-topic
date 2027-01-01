import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

// Runs the patterns of the tool itself over a few texts, and gives back what it takes each of them for
const LOOK = `
import importlib.util, json, re, sys
spec = importlib.util.spec_from_file_location("tool", sys.argv[1])
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)
print(json.dumps([[name for name, pattern in tool.SECRETS.items() if re.search(pattern, text.encode())] for text in json.load(sys.stdin)]))
`;
const look = (tool: string, texts: string[]): unknown => JSON.parse(execFileSync('python3', ['-I', '-B', '-c', LOOK, tool], { encoding: 'utf8', input: JSON.stringify(texts) }));

// All made up, and put together here: in one piece they would stop the search of the history
const rest = (count: number): string => 'Ab8_-'.repeat(20).slice(0, count);
const KEY = 'AQ.' + rest(50);

it.each(['tools/scan_repo.py', 'tools/check_apk.py'])('%s notices both kinds of Google keys', (tool) => {
  const google = ['Google key'];
  expect(look(tool, [KEY, `key="${KEY}"`, `Bearer ${KEY}\n`, `?key=${KEY}&x=1`, 'AIza' + rest(35)])).toEqual([google, google, google, google, google]);
});
it.each(['tools/scan_repo.py', 'tools/check_apk.py'])('%s takes nothing else for one', (tool) => {
  // The name of a key's beginning, a short false one, a sentence, and a signed token whose middle part ends in AQ
  const fine = ["startsWith('AQ.')", 'AQ.FALSE-KEY', 'The FAQ. ' + rest(50), 'FAQ.' + rest(50), 'eyJ' + rest(30) + 'AQ.' + rest(43), 'x-AQ.' + rest(43)];
  expect(look(tool, fine)).toEqual(fine.map(() => []));
});
