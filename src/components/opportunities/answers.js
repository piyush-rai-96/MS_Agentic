// What the Agent says about one opportunity: its impact, the next steps and the answers to
// follow-up questions. Everything is worked out from the scan and the planning model.

import {
  CUTOFF_LABEL,
  formatMoney,
  formatUnits,
  PRICES_LIVE_LABEL,
  recommendedAction,
  SCAN_LABEL,
  strategyLabel,
} from '../../data/opportunityScan/engine';
import { CHANNEL, COUNTRY } from '../../data/opportunityScan/seed';
import { dateLabel, impactOf, MAP_MAX_DISCOUNT } from '../../data/opportunityScan/strategyPlan';

export const pct = (v) => `${Math.round(v)}%`;
const department = (opp) => opp.department.replace(/_/g, ' ');

/** "30% → 40% → 50%", with repeats folded so a held price isn't listed twice. */
export const pathText = (discounts) =>
  discounts.filter((d, i) => d !== discounts[i - 1]).map((d) => `${d}%`).join(' → ');

export function nextSteps(opp) {
  const action = recommendedAction(opp);
  if (action.key === 'stores') {
    return [
      'Confirm the store groups to add; I have pre-selected the missing ones.',
      `I create a V2 Draft of ${strategyLabel(opp.strategy)} and route it to ${opp.owner}, the strategy owner.`,
      `Once approved it takes effect from the strategy's next price change, ${dateLabel(impactOf(opp).start)}.`,
    ];
  }
  if (action.key === 'rule') {
    return [
      opp.extendMode === 'extend'
        ? `Add ${opp.className} to the existing clearance rule.`
        : `Set up a clearance rule for ${department(opp)} covering ${opp.className}.`,
      "The rule evaluates on the next daily run; price changes wait for your approval.",
      'If prices have to move this week, create a strategy instead. I can build it with you.',
    ];
  }
  return [
    'Build the markdown strategy with me: I group the stock, recommend a priority and pre-fill the scope and guardrails.',
    'Once the draft is saved, open the Workbench to run the optimizer and review its recommended prices.',
    `Submit for approval by ${CUTOFF_LABEL} so the first price change can go live ${PRICES_LIVE_LABEL}.`,
  ];
}

/** The follow-up questions worth asking next about one opportunity. */
export function followUps(opp, current) {
  const action = recommendedAction(opp);
  const questions = [
    { topic: 'wait', label: 'What does it cost me to wait another week?' },
    { topic: 'discount', label: 'What markdown path would you recommend?' },
    { topic: 'stores', label: 'Which stores hold this stock?' },
    opp.excluded?.length && { topic: 'held', label: 'What stock did you hold back, and why?' },
    { topic: 'next', label: 'What’s the best next step for this?' },
  ]
    .filter((q) => q && q.topic !== current)
    .slice(0, 3)
    .map((q) => ({ ...q, id: `topic:${q.topic}`, type: 'topic', oppId: opp.id }));
  const start = {
    id: `action:${action.key}`,
    type: 'action',
    action: action.key,
    oppId: opp.id,
    label: action.key === 'draft' ? 'Build the strategy with me' : action.label,
  };
  return [...questions, start];
}

/** Reads which question a typed message is asking. */
export function topicOf(text) {
  const t = text.toLowerCase();
  if (/held|skipped|exclud|promo|receipt/.test(t)) return 'held';
  if (/wait|delay|do nothing|don'?t act|impact|risk|lose|cost of|what happens/.test(t)) return 'wait';
  if (/margin|\bgm\b|profit/.test(t)) return 'margin';
  if (/discount|price|how deep|how much off|markdown|mark ?down|\bpath\b/.test(t)) return 'discount';
  if (/store|where/.test(t)) return 'stores';
  if (/why|reason|flag|detect|how did you/.test(t)) return 'why';
  if (/rule|coverage/.test(t)) return 'rule';
  if (/unit|inventory|stock|how many|quantity/.test(t)) return 'units';
  if (/rank|urgent|priority|important/.test(t)) return 'rank';
  if (/next|should|recommend|what (do|can)|how (do|to|should)|proceed|guide|help/.test(t)) return 'next';
  return null;
}

/**
 * One answer, written as a short run of paragraphs with optional supporting figures and points,
 * so a business reader gets the context first and the detail underneath. Any figures are estimates
 * from the scan and planning model; the Workbench optimizer sets final prices and projections.
 */
export function answerFor(topic, opp, { open = [], other } = {}) {
  const impact = impactOf(opp);
  const { plan, baseline } = impact;
  const exit = impact.hasExit ? dateLabel(impact.end) : null;
  const atExit = exit ? `by its exit on ${exit}` : 'after about eight weeks (no exit date is set)';
  const action = recommendedAction(opp);
  const region = `${COUNTRY} ${CHANNEL}`;

  switch (topic) {
    case 'wait':
      return {
        paragraphs: [
          `If this stays as it is, roughly ${formatUnits(baseline.leftUnits)} of today's ${formatUnits(opp.units)} units — about ${formatMoney(baseline.leftValue)} at retail — would still be on hand ${atExit}. It's selling at only about ${formatUnits(impact.weeklyUnits)} units a week at full price, so it won't clear on its own in the time left.`,
          impact.hasExit
            ? `Timing is the lever here. The stock exits on ${exit}, and every week you wait is one fewer price change before then — so more of it ends up clearing late or not at all. There's very little room to let it slip.`
            : `There's no fixed exit date, but the longer it sits the more weeks of supply pile up, so acting now keeps the markdown shallow rather than forcing a deeper cut later.`,
        ],
        points: [opp.gapType !== 'store' && `Approval is due ${CUTOFF_LABEL} so the first price change can go live ${PRICES_LIVE_LABEL}.`].filter(Boolean),
      };
    case 'discount':
      return {
        paragraphs: [
          opp.gapType === 'store'
            ? `These stores would simply pick up the already-approved ${strategyLabel(opp.strategy)} prices from ${dateLabel(impact.start)}, so the stock clears on the same path as the rest of the strategy rather than on a plan of its own.`
            : `To size it, I'd open around ${impact.discounts[0]}% and step down along ${pathText(impact.discounts)}, reviewed weekly from ${dateLabel(impact.start)}. That's the gentlest path that still ${impact.goal === 'clear' ? 'puts clearing the stock first' : 'balances sell-through against margin'}.`,
          `Treat this as the recommended approach to frame the opportunity, not a final price. When you create the draft and run the optimizer in the Workbench, it sets the exact prices within these guardrails.`,
        ],
        facts: [
          ['Estimated sell-through', pct(plan.st)],
          ['Estimated recovery', formatMoney(plan.sales)],
          ['Left unsold (est.)', formatMoney(plan.leftValue)],
        ],
        points: opp.map ? [`These are MAP items, so I'd cap the discount at ${MAP_MAX_DISCOUNT}% — worth confirming against your MAP list.`] : [],
      };
    case 'stores': {
      const groups = opp.storeGroups ?? [];
      const each = Math.floor(opp.stores / (groups.length || 1));
      return {
        paragraphs: [
          opp.gapType === 'store'
            ? `${opp.stores} stores hold this stock but sit outside ${strategyLabel(opp.strategy)}. They're in the same Country, Division and Channel, so the cleanest fix is to add them to that live strategy rather than build a new one.`
            : `This stock sits in ${opp.stores} stores across ${groups.length} store ${groups.length === 1 ? 'group' : 'groups'} in ${region}. Grouping them lets a single price plan cover the whole footprint in one pass.`,
        ],
        facts: groups.map((g, i) => [g, `about ${each + (i < opp.stores % groups.length ? 1 : 0)} stores`]),
        points: ['Outlet store groups are left out of opportunity alerts, since that stock clears through a different route.'],
      };
    }
    case 'held': {
      const heldUnits = opp.excluded?.reduce((s, e) => s + e.units, 0) ?? 0;
      return opp.excluded?.length
        ? {
            paragraphs: [
              `I held ${formatUnits(heldUnits)} of the ${formatUnits(opp.units)} eligible units out of this opportunity so nothing gets marked down twice or before it should be.`,
              `Those units aren't lost — they stay visible and re-enter a future scan once the reason no longer applies, so you keep the full picture.`,
            ],
            points: opp.excluded.map((e) => `${formatUnits(e.units)} units skipped: ${e.reason}.`),
          }
        : { paragraphs: [`Nothing was held back — all ${formatUnits(opp.units)} eligible units are included in this opportunity.`] };
    }
    case 'margin':
      return {
        paragraphs: [
          plan.margin >= 0
            ? `On the path I've sketched I'd estimate around ${formatMoney(plan.margin)} of gross margin at about ${pct(plan.gmPct)} GM, after roughly ${formatMoney(plan.markdown)} of markdown.`
            : `Clearing this stock fully would spend about ${formatMoney(plan.markdown)} on markdown and push gross margin negative — a real sign of how much is at stake if it isn't actioned early.`,
          `If protecting margin matters more than speed, tell me to prioritise margin and I'll shape a shallower path: it holds more margin but clears less of the stock before the exit date. The optimizer then works within whichever priority you set.`,
        ],
      };
    case 'why':
      return {
        paragraphs: [
          `I surfaced ${opp.productGroup} in the ${SCAN_LABEL} inventory scan because it met the clearance-candidate criteria and nothing is set up to act on it today:`,
        ],
        points: opp.why,
      };
    case 'rule':
      if (opp.gapType === 'rule') {
        return {
          paragraphs: [
            opp.extendMode === 'extend'
              ? `A clearance rule already watches ${department(opp)}, but the ${opp.className} class is excluded from it, so nothing picks this stock up automatically. Extending it reuses the department's own clearance criteria, just widened to include ${opp.className} — which closes the gap for future seasons.`
              : `There's no clearance rule for ${department(opp)} yet, so nothing watches ${opp.className}. With no department criteria to reuse, a new rule falls back to the standard clearance template — 12+ weeks of supply, sell-through under 35% and more than 300 units — and starts once that's met.`,
          ],
          points: ['I never change a rule on my own; you review and confirm it first.'],
        };
      }
      return {
        paragraphs: [
          opp.gapType === 'store'
            ? `This one is about store coverage on a live strategy rather than a rule — the stock is in stores the strategy doesn't yet reach.`
            : `No Auto Clearance rule covers this stock today. The quickest fix is a markdown strategy now; a rule can follow for future seasons so it's caught automatically next time.`,
        ],
      };
    case 'units':
      return {
        paragraphs: [
          `There are ${formatUnits(opp.units)} units in play across ${opp.cpids} styles and ${opp.stores} stores, worth ${formatMoney(opp.value)} at current retail. That retail value, weighted by how little time is left, is what drives where this sits in the ranking.`,
        ],
      };
    case 'rank': {
      const rank = open.findIndex((o) => o.id === opp.id) + 1;
      return {
        paragraphs: [
          `${rank ? `It ranks #${rank} of ${open.length}. ` : ''}I rank each opportunity by retail $ at risk multiplied by urgency — here that's ${formatMoney(opp.value)} × ${opp.urgency.mult} (${opp.urgency.label.toLowerCase()}) — so the stock with the most value and the least time rises to the top.`,
        ],
        points: ['Up to 4 weeks to exit counts three times, 5 to 8 weeks twice, anything longer once.'],
      };
    }
    case 'compare':
      return {
        paragraphs: [
          `${opp.productGroup} carries ${formatMoney(opp.value)} with ${opp.weeksToExit ?? 'no set'} weeks left, while ${other.productGroup} carries ${formatMoney(other.value)} with ${other.weeksToExit ?? 'no set'} weeks left. Weighing value against time, I'd take ${opp.score >= other.score ? opp.productGroup : other.productGroup} first.`,
        ],
        facts: [
          [opp.productGroup, `${formatMoney(opp.value)} · ${opp.urgency.label}`],
          [other.productGroup, `${formatMoney(other.value)} · ${other.urgency.label}`],
        ],
      };
    case 'next':
      return {
        paragraphs: [
          `My recommendation is to ${action.label.toLowerCase()}. ${action.reason}`,
          `Here's how that plays out from here:`,
        ],
        points: nextSteps(opp),
      };
    default:
      return {
        paragraphs: [
          `Happy to go deeper on ${opp.productGroup}. I can explain why it was flagged, what it costs to wait, the markdown path I'd recommend, which stores hold the stock, or build the strategy with you — just ask.`,
        ],
      };
  }
}

