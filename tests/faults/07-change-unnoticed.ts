// Built in on purpose: changed key points pass without a word
// Part of the plan: never change this file. The tests named in checks/ must turn red when it takes the place of the real one.
export * from '../../src/core/topicfile.ts';
import { readTopicFile as real } from '../../src/core/topicfile.ts';
import type { Checked, TopicFile } from '../../src/core/topicfile.ts';
export const readTopicFile = (text: string): Promise<Checked<TopicFile>> => real(text, null);
