// Plain-language answers to the follow-up questions a planner can ask during the Strategy Health
// flow. Each returns structured paragraphs (and optional supporting facts) for AnswerReply.

import { GM_GAP, KPIS, OBJECTIVE } from '../../data/strategyHealth/seed';
import { pct, pts, recommendedScenario, scenarioById } from '../../data/strategyHealth/engine';

const kpi = (id) => KPIS.find((k) => k.id === id);

/** The follow-up chips offered, keyed so each screen can pick the relevant ones. */
export const TOPICS = {
  reopt: { id: 'reopt', type: 'topic', topic: 'reopt', label: "Why isn't re-optimizing enough?" },
  corrected: { id: 'corrected', type: 'topic', topic: 'corrected', label: 'How does corrected demand work?' },
  bands: { id: 'bands', type: 'topic', topic: 'bands', label: 'Where is the margin leaking?' },
  capVsSplit: { id: 'capVsSplit', type: 'topic', topic: 'capVsSplit', label: 'Why 45% Cap over Regional Split?' },
  live: { id: 'live', type: 'topic', topic: 'live', label: 'What happens to the live strategy?' },
  belowCost: { id: 'belowCost', type: 'topic', topic: 'belowCost', label: 'Is below-cost pricing an error?' },
};

export const DIAGNOSIS_FOLLOWUPS = [TOPICS.reopt, TOPICS.corrected, TOPICS.bands];
export const OPTIONS_FOLLOWUPS = [TOPICS.capVsSplit, TOPICS.live, TOPICS.belowCost];

/** Maps a typed question to a topic, or null to fall back to help. */
export function topicOf(text) {
  const t = text.toLowerCase();
  if (/re-?opt|optimi[sz]|re-?run|enough|sufficient/.test(t)) return 'reopt';
  if (/correct|re-?scor|demand model|elasticit|ada/.test(t)) return 'corrected';
  if (/band|mix|leak|below.?cost|margin loss|where/.test(t)) return 'bands';
  if (/45\s?%|discount cap|regional|split|\bs[23]\b|why.*(recommend|best|over)|compare|pick/.test(t)) return 'capVsSplit';
  if (/live|pause|retire|source|happen|approv/.test(t)) return 'live';
  if (/below.?cost|loss.?making|is .* error/.test(t)) return 'belowCost';
  return null;
}

export function answerFor(topic) {
  switch (topic) {
    case 'reopt':
      return {
        paragraphs: [
          `Re-optimizing alone doesn't fix this. The optimizer projects ${pct(kpi('optimizer').gm)} GM, but that assumes the old ADA elasticity curve. When I re-score the same plan on the demand we actually saw at PCD 1, it drops to ${pct(kpi('corrected').gm)} GM — a ${pts(GM_GAP)} gap.`,
          `That gap is why re-optimization is marked "not sufficient": the plan looks fine in the optimizer yet still misses the ${pct(OBJECTIVE.gm)} objective once real price response is factored in. The recovery scenarios each close that gap a different way.`,
        ],
      };
    case 'corrected':
      return {
        paragraphs: [
          `Corrected demand re-scores every discount band by how units actually responded, instead of trusting the forecast. For each band I blend the actual-to-forecast unit ratio with the model, weighted by how much evidence there is, and cap it at the stock on hand.`,
          `On 50%+ off, real units ran +114% above the elasticity curve (3.1x forecast), so the corrected view credits far less margin than the optimizer. It's the honest read of where the strategy is heading.`,
        ],
      };
    case 'bands':
      return {
        paragraphs: [
          `The margin is leaking in the deepest bands. The combined 50%+ share jumped from 30% forecast to 63% actual, and the 60%+ below-cost band alone went from 12% to 42% of units — 3.5x the plan.`,
          `Those 60%+ units carry a -14% band margin, so every extra unit there pulls the blended GM down. That's what the 45% Discount Cap is designed to stop.`,
        ],
      };
    case 'capVsSplit': {
      const cap = recommendedScenario();
      const split = scenarioById('STR-2857-SPLIT');
      return {
        paragraphs: [
          `The ${cap.name} ranks first because it lands closest to both objectives on corrected demand: ${pct(cap.corr.gm)} GM and ${pct(cap.corr.st)} ST, against the ${pct(OBJECTIVE.gm)} GM and ${pct(OBJECTIVE.st)} ST goals. It gets there with one strategy-level change, so it's also the smallest edit.`,
          `The ${split.name} recovers less margin (${pct(split.corr.gm)} GM) and needs two structural changes, regional pricing and an end-date unlock, so it ranks second. The 45% Cap wins on both objective fit and the smallest-change tie-breaker.`,
        ],
      };
    }
    case 'live':
      return {
        paragraphs: [
          `Nothing happens to the live strategy until you approve a clone. I only ever work on sandboxed copies, so #STR-2857 keeps running as-is while you review.`,
          `When you approve one, the live strategy is flagged to pause so there's no SKU-store overlap, the other agent clones are archived, and the approved clone moves into the approval cut-off and export checks before any prices change in stores.`,
        ],
      };
    case 'belowCost':
      return {
        paragraphs: [
          `Below-cost pricing isn't treated as an error on its own. When an overall GM objective or margin floor is guarding the strategy, some below-cost units can still be the right call to clear stock.`,
          `The 45% Cap is recommended because its corrected GM of ${pct(recommendedScenario().corr.gm)} protects the ${pct(OBJECTIVE.gm)} objective while holding sell-through at ${pct(recommendedScenario().corr.st)} — not because it removes every below-cost unit.`,
        ],
      };
    default:
      return {
        paragraphs: [
          `I can explain why re-optimizing isn't enough, how corrected demand is scored, where the margin is leaking, why the 45% Cap is recommended over the Regional Split, or what happens to the live strategy when you approve a clone. Ask away, or open a recovery option to act.`,
        ],
      };
  }
}
