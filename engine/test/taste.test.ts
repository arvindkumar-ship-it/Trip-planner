import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fitTaste, interest, nextPair, priorTaste, topTags, type Comparison } from '../src/taste';
import { city, places } from './fixtures';

const sights = city.places.filter((place) => place.category !== 'food');

/** Answers every question as a person who loves temples and dislikes markets would. */
function answerAsDevotee(a: (typeof sights)[number], b: (typeof sights)[number]): Comparison {
  const love = (place: typeof a) => (place.tags.includes('spiritual') ? 2 : 0) - (place.tags.includes('shopping') ? 2 : 0);
  return love(a) >= love(b) ? { preferred: a.id, other: b.id } : { preferred: b.id, other: a.id };
}

describe('taste learning', () => {
  it('starts from what the person said', () => {
    const taste = priorTaste('adult', ['history'], ['shopping']);
    assert.ok(interest(taste, places.get('city-palace')!) > interest(taste, places.get('bapu-bazaar')!));
  });

  it('learns a hidden preference from a handful of answers', () => {
    const prior = priorTaste('adult');
    const comparisons: Comparison[] = [];
    let taste = prior;

    for (let question = 0; question < 8; question++) {
      const pair = nextPair(taste, comparisons, sights, places);
      assert.ok(pair, 'there is always another informative question');
      comparisons.push(answerAsDevotee(...pair));
      taste = fitTaste(prior, comparisons, places);
    }

    assert.equal(topTags(taste, 1)[0], 'spiritual');
    assert.ok(taste.shopping < 0);
    assert.ok(interest(taste, places.get('birla-mandir')!) > interest(taste, places.get('johari-bazaar')!));
  });

  it('never asks the same pair twice', () => {
    const prior = priorTaste('adult');
    const comparisons: Comparison[] = [];
    const seen = new Set<string>();
    for (let question = 0; question < 12; question++) {
      const [a, b] = nextPair(prior, comparisons, sights, places)!;
      const key = [a.id, b.id].sort().join('|');
      assert.ok(!seen.has(key));
      seen.add(key);
      comparisons.push({ preferred: a.id, other: b.id });
    }
  });
});
