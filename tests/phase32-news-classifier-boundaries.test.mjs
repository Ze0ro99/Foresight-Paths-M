import assert from 'node:assert/strict';
import test from 'node:test';

import { classifyGdeltArticle } from '../supabase/functions/news-refresh/workbench.mjs';

// Live regression 2027-01-01 (main f2ad3dd, /api/news): substring and
// bare ambiguous keywords put crime/lifestyle stories into reserved
// health/energy/science slots, so those categories showed no genuine
// current story of their kind.
test('live misclassified headlines no longer claim reserved categories', () => {
  assert.equal(
    classifyGdeltArticle('Man in custody after woman dies and another hospitalised after alleged attack in WA'),
    'other',
    'hospitalised after an attack is not an outbreak story',
  );
  assert.equal(
    classifyGdeltArticle('Woman , 65 , goes from fatigued to having energy with 80p - a - day buy Sara Cox uses'),
    'other',
    'personal energy is not the energy sector',
  );
  assert.equal(
    classifyGdeltArticle('Handwerker geben Gas : Kita - Eröffnung auf den letzten Drücker'),
    'other',
    'idiomatic "geben Gas" is not gas supply',
  );
  assert.equal(
    classifyGdeltArticle('Transformez votre garde - manger en un espace fonctionnel et accueillant'),
    'other',
    'French "espace" must not match "space"',
  );
  assert.equal(
    classifyGdeltArticle('Workspace tips to help refocus and stay productive in the New Year'),
    'other',
    '"workspace" must not match "space"',
  );
  assert.equal(
    classifyGdeltArticle('KMTC Bungoma Final Year Orthopaedic Technology Student Dies After Prolonged Diabetes Battle'),
    'other',
    'bare "technology" in a course name is not a science story',
  );
});

test('genuine category headlines still classify', () => {
  assert.equal(classifyGdeltArticle('Public health outbreak investigation begins'), 'health');
  assert.equal(classifyGdeltArticle('Hospital patients evacuated after fire'), 'health');
  assert.equal(classifyGdeltArticle('New vaccine trial shows protection against the virus'), 'health');
  assert.equal(classifyGdeltArticle('Oil and gas pipeline supply disruption'), 'energy');
  assert.equal(classifyGdeltArticle('Energy prices surge as power grid fails'), 'energy');
  assert.equal(classifyGdeltArticle('Oil price jumps after fresh strikes on Iran'), 'energy');
  assert.equal(classifyGdeltArticle('Artificial intelligence is catching hidden lung cancers'), 'science');
  assert.equal(classifyGdeltArticle('Space agency launches satellite'), 'science');
  assert.equal(classifyGdeltArticle('Astronomers publish asteroid observation'), 'science');
  assert.equal(
    classifyGdeltArticle('LUNR Aerospace Announces Completion of Manufacturing of IGNITER-01 Rocket Engine Ignition Hardware'),
    'science',
    'aerospace/rocket-engine stories stay science without substring matching',
  );
  assert.equal(classifyGdeltArticle('Italian utility says customer data stolen in AI-assisted cyberattack'), 'cyber');
  assert.equal(classifyGdeltArticle('Gold prices fall as inflation data shifts'), 'economy');
  assert.equal(classifyGdeltArticle('Strong earthquake reported near the coast'), 'disasters');
  assert.equal(classifyGdeltArticle('Ceasefire announced after military conflict'), 'conflict');
});
