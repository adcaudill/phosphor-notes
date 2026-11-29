import { describe, it, expect } from 'vitest';
import { calculateReadingStats, calculateTopWords } from '../readingStats';

const words = (doc: string, n = 10): string[] => calculateTopWords(doc, n).map((w) => w.word);

describe('calculateTopWords', () => {
  it('does not merge the parts of a namespaced wiki-link into one word', () => {
    const doc = 'Met [[People/Ada Varga]] twice. [[People/Ada Varga]] again.';
    const top = words(doc);
    expect(top).not.toContain('peopleada');
    expect(top).toContain('ada');
    expect(top).toContain('varga');
    // The folder name isn't something the reader wrote
    expect(top).not.toContain('people');
  });

  it('uses a wiki-link alias, and ignores #heading parts', () => {
    expect(words('See [[Projects/Garden Plan|the garden]] and [[Seeds#Potatoes]].')).toEqual(
      expect.arrayContaining(['garden', 'seeds'])
    );
    expect(words('[[Seeds#Potatoes]]')).not.toContain('potatoes');
    expect(words('[[Projects/Garden Plan|the garden]]')).not.toContain('projects');
  });

  it('splits on punctuation instead of fusing words', () => {
    const top = words('lighthouse/keeper lighthouse—keeper lighthouse,keeper');
    expect(top).toEqual(expect.arrayContaining(['lighthouse', 'keeper']));
    expect(top).not.toContain('lighthousekeeper');
  });

  it('keeps accented letters and apostrophes', () => {
    const top = words('Café café CAFÉ. The keeper’s lamp, the keeper’s log.');
    expect(calculateTopWords('Café café CAFÉ', 1)[0]).toEqual({ word: 'café', count: 3 });
    expect(top).toContain("keeper's");
    expect(top).not.toContain('caf');
  });

  it('skips bare numbers', () => {
    expect(words('1,200 words on chapter 2, then 1,200 more words')).not.toEqual(
      expect.arrayContaining(['1', '200', '2'])
    );
    expect(words('1,200 words on chapter 2, then 1,200 more words')).toContain('words');
  });

  it("doesn't change how the word count treats links (link names apply to top words only)", () => {
    // The full link path is still counted, as before: "Projects/The", "Lighthouse",
    // "Keeper/Chapter", "2", plus "See" and "it".
    expect(
      calculateReadingStats('See [[Projects/The Lighthouse Keeper/Chapter 2]] it').wordCount
    ).toBe(6);
  });

  it('counts and orders by frequency, ignoring frontmatter and stopwords', () => {
    const doc = '---\ntitle: Lamp\n---\nThe lamp and the lamp and the fog.';
    expect(calculateTopWords(doc, 2)).toEqual([
      { word: 'lamp', count: 2 },
      { word: 'fog', count: 1 }
    ]);
  });
});
