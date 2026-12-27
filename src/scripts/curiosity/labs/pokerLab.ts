import { LABS, clamp, lerp, type LabContext, type LabInstance } from '../types';

type Suit = '♠' | '♥' | '♦' | '♣';

interface Card {
  rank: string;
  suit: Suit;
  red: boolean;
}

interface Scenario {
  name: string;
  hole: [Card, Card];
  flop: [Card, Card, Card];
  outsCount: number;
  pot: number;
  defaultCall: number;
  turnHitCard: Card;
  turnMissCard: Card;
  riverHitCard: Card;
  riverMissCard: Card;
}

function c(rank: string, suit: Suit): Card {
  return { rank, suit, red: suit === '♥' || suit === '♦' };
}

const SCENARIOS: Scenario[] = [
  {
    name: 'Nut Flush Draw',
    hole: [c('A', '♥'), c('K', '♥')],
    flop: [c('9', '♥'), c('4', '♥'), c('7', '♣')],
    outsCount: 9,
    pot: 100,
    defaultCall: 35,
    turnHitCard: c('Q', '♥'),
    turnMissCard: c('2', '♠'),
    riverHitCard: c('6', '♥'),
    riverMissCard: c('J', '♦'),
  },
  {
    name: 'Open-Ended Straight',
    hole: [c('J', '♠'), c('10', '♠')],
    flop: [c('9', '♦'), c('8', '♣'), c('2', '♥')],
    outsCount: 8,
    pot: 100,
    defaultCall: 30,
    turnHitCard: c('Q', '♣'),
    turnMissCard: c('3', '♦'),
    riverHitCard: c('7', '♥'),
    riverMissCard: c('K', '♣'),
  },
  {
    name: 'Flush + Straight Combo',
    hole: [c('Q', '♦'), c('J', '♦')],
    flop: [c('10', '♦'), c('9', '♦'), c('2', '♣')],
    outsCount: 15,
    pot: 100,
    defaultCall: 65,
    turnHitCard: c('K', '♠'),
    turnMissCard: c('4', '♣'),
    riverHitCard: c('3', '♦'),
    riverMissCard: c('7', '♠'),
  },
  {
    name: 'Gutshot Trap',
    hole: [c('A', '♣'), c('Q', '♠')],
    flop: [c('K', '♦'), c('10', '♥'), c('3', '♣')],
    outsCount: 4,
    pot: 100,
    defaultCall: 45,
    turnHitCard: c('J', '♠'),
    turnMissCard: c('6', '♦'),
    riverHitCard: c('J', '♣'),
    riverMissCard: c('5', '♥'),
  },
];

export function createPokerLab(): LabInstance {
  let ctxInfo: LabContext = {
    width: 600,
    height: 348,
    dpr: 1,
    reducedMotion: false,
    onCaptionChange: () => {},
    requestRender: () => {},
  };

  let scenarioIdx = 0;
  let callAmount = SCENARIOS[0].defaultCall;
  let street: 'flop' | 'turn' | 'river' = 'flop';
  let decision: 'none' | 'call' | 'fold' = 'none';

  // Lock already-revealed runout so Call/Fold never resamples visible turn/river cards
  let turnRevealed = false;
  let riverRevealed = false;
  let turnHit = false;
  let riverHit = false;
  let turnFlip = 0;
  let riverFlip = 0;
  let evNeedle = 0;

  let verdictTitle = '';
  let verdictGood = true;

  let simActive = false;
  let simStep = 0;
  let simTimer = 0;
  let simActual: number[] = [];
  let simExpected: number[] = [];
  let simWins = 0;

  let draggingBet = false;

  // Responsive layout rects computed in resize() / init()
  let pad = 20;
  let cardW = 54;
  let cardH = 74;
  let cardGap = 8;
  let boardY = 12;
  let boardRect = { x: 20, y: 12, w: 300, h: 74 };
  let midY = 104;
  let holeW = 48;
  let holeH = 66;
  let meterX = 140;
  let meterW = 200;
  let barRect = { x: 140, y: 136, w: 200, h: 20 };
  let footTop = 196;

  function computeLayout() {
    const w = ctxInfo.width;
    const h = ctxInfo.height;
    pad = w < 420 ? 12 : 20;
    const maxCardW = Math.floor((w - pad * 2 - 36) / 5.3);
    cardW = clamp(maxCardW, 44, 60);
    cardH = Math.round(cardW * 1.35);
    cardGap = clamp(Math.round(cardW * 0.16), 6, 10);
    boardY = 12;
    boardRect = {
      x: pad,
      y: boardY,
      w: cardW * 5 + cardGap * 4,
      h: cardH,
    };

    midY = boardY + cardH + 18;
    holeW = Math.round(cardW * 0.88);
    holeH = Math.round(cardH * 0.88);
    meterX = pad + holeW * 2 + 20;
    meterW = Math.max(116, w - meterX - pad);
    barRect = { x: meterX, y: midY + 34, w: meterW, h: 20 };
    footTop = Math.max(midY + holeH + 18, h - 108);
  }

  function currentScenario(): Scenario {
    return SCENARIOS[scenarioIdx];
  }

  function exactEquity(): number {
    const sc = currentScenario();
    if (street === 'river') {
      return turnHit || riverHit ? 1 : 0;
    }
    if (street === 'turn') {
      if (turnHit) return 1;
      return sc.outsCount / 46;
    }
    const missBoth = ((47 - sc.outsCount) / 47) * ((46 - sc.outsCount) / 46);
    return 1 - missBoth;
  }

  function calcEV(eq = exactEquity()): number {
    const pot = currentScenario().pot;
    return eq * (pot + callAmount) - callAmount;
  }

  function potOdds(): number {
    const pot = currentScenario().pot;
    return callAmount / (pot + callAmount);
  }

  function emitCaption() {
    if (decision !== 'none' && verdictTitle) {
      ctxInfo.onCaptionChange(verdictTitle);
      return;
    }
    const ev = calcEV();
    const eqPct = Math.round(exactEquity() * 100);
    const oddsPct = Math.round(potOdds() * 100);
    const sign = ev >= 0 ? '+' : '-';
    ctxInfo.onCaptionChange(
      `${currentScenario().name}: ${eqPct}% equity vs ${oddsPct}% required (${sign}$${Math.abs(Math.round(ev))} expected value).`,
    );
  }

  function loadScenario(idx: number) {
    scenarioIdx = ((idx % SCENARIOS.length) + SCENARIOS.length) % SCENARIOS.length;
    callAmount = currentScenario().defaultCall;
    resetHand(true);
  }

  function resetHand(shouldEmit = true) {
    street = 'flop';
    decision = 'none';
    turnRevealed = false;
    riverRevealed = false;
    turnHit = false;
    riverHit = false;
    turnFlip = 0;
    riverFlip = 0;
    verdictTitle = '';
    verdictGood = true;
    simActive = false;
    simActual = [];
    simExpected = [];
    simStep = 0;
    simWins = 0;
    if (shouldEmit) emitCaption();
    ctxInfo.requestRender();
  }

  function applyCallAmount(nextRaw: number) {
    const next = clamp(Math.round(nextRaw / 5) * 5, 10, 120);
    if (next !== callAmount) {
      callAmount = next;
      if (street === 'river' && decision !== 'none') {
        resetHand(true);
      } else {
        emitCaption();
        ctxInfo.requestRender();
      }
    }
  }

  function runDecision(choice: 'call' | 'fold') {
    if (street === 'river' && decision !== 'none') {
      loadScenario(scenarioIdx + 1);
      return;
    }

    const sc = currentScenario();
    const evAtDecision = calcEV();
    const wasPlusEV = evAtDecision >= 0;
    decision = choice;

    // Preserve any already-revealed turn/river card; only sample unseen streets
    if (!turnRevealed) {
      turnHit = Math.random() < sc.outsCount / 47;
      turnRevealed = true;
      turnFlip = ctxInfo.reducedMotion ? 1 : 0.01;
    }
    if (!riverRevealed) {
      riverHit = !turnHit && Math.random() < sc.outsCount / 46;
      riverRevealed = true;
      riverFlip = ctxInfo.reducedMotion ? 1 : street === 'flop' ? -0.32 : 0.01;
    }

    const won = turnHit || riverHit;
    street = 'river';

    if (choice === 'call') {
      if (wasPlusEV && won) {
        verdictTitle = 'Good bet, won: positive expected value call paid off.';
        verdictGood = true;
      } else if (wasPlusEV && !won) {
        verdictTitle = 'Good bet, bad luck: still the right call by expected value.';
        verdictGood = true;
      } else if (!wasPlusEV && won) {
        verdictTitle = 'Bad bet, bailed out: a lucky river hides negative expected value.';
        verdictGood = false;
      } else {
        verdictTitle = 'Bad bet, lost: pot odds were too steep for this draw.';
        verdictGood = false;
      }
    } else {
      if (!wasPlusEV) {
        verdictTitle = won
          ? 'Disciplined fold: right math even though the draw hit.'
          : 'Disciplined fold: avoided a negative expected value call.';
        verdictGood = true;
      } else {
        verdictTitle = 'Tight fold: gave up positive expected value.';
        verdictGood = false;
      }
    }
    emitCaption();
    ctxInfo.requestRender();
  }

  function revealNextStreet() {
    const sc = currentScenario();
    if (street === 'flop') {
      if (!turnRevealed) {
        turnHit = Math.random() < sc.outsCount / 47;
        turnRevealed = true;
      }
      street = 'turn';
      turnFlip = ctxInfo.reducedMotion ? 1 : 0.01;
      emitCaption();
    } else if (street === 'turn') {
      if (!riverRevealed) {
        riverHit = !turnHit && Math.random() < sc.outsCount / 46;
        riverRevealed = true;
      }
      street = 'river';
      riverFlip = ctxInfo.reducedMotion ? 1 : 0.01;
      emitCaption();
    } else {
      loadScenario(scenarioIdx + 1);
    }
    ctxInfo.requestRender();
  }

  function startSim100() {
    const eq = exactEquity();
    const ev = calcEV(eq);
    simActive = true;
    simStep = 0;
    simTimer = 0;
    simActual = [0];
    simExpected = [0];
    simWins = 0;

    if (ctxInfo.reducedMotion) {
      let running = 0;
      const pot = currentScenario().pot;
      for (let i = 1; i <= 100; i++) {
        const hit = Math.random() < eq;
        if (hit) simWins++;
        running += hit ? pot : -callAmount;
        simActual.push(running);
        simExpected.push(ev * i);
      }
      simStep = 100;
      simActive = false;
      ctxInfo.onCaptionChange(
        `100 hands (${simWins} hits): actual ${running >= 0 ? '+' : '-'}$${Math.abs(Math.round(running))} vs expected ${ev * 100 >= 0 ? '+' : '-'}$${Math.abs(Math.round(ev * 100))}.`,
      );
    }
    ctxInfo.requestRender();
  }

  function drawCard(
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    card: Card | null,
    flipProgress: number,
    highlight = false,
  ) {
    const p = clamp(flipProgress, 0, 1);
    const faceUp = card !== null && p >= 0.5;
    const flipping = card !== null && p > 0 && p < 1;
    const arc = flipping ? Math.sin(p * Math.PI) : 0;
    const liftY = -arc * 6;
    const popScale = 1 + arc * 0.04;
    const scaleX = card === null ? 1 : Math.max(0.06, Math.abs(Math.cos(p * Math.PI))) * popScale;

    g.save();
    g.translate(x + w * 0.5, y + h * 0.5 + liftY);
    g.scale(scaleX, popScale);
    g.translate(-w * 0.5, -h * 0.5);

    const r = 5;
    g.beginPath();
    g.roundRect(0, 0, w, h, r);

    if (!faceUp) {
      g.fillStyle = '#fafafa';
      g.fill();
      g.strokeStyle = '#cccccc';
      g.lineWidth = 1.25;
      g.stroke();

      // Single batched diagonal crosshatch stroke path
      g.save();
      g.clip();
      g.strokeStyle = '#e5e5e5';
      g.lineWidth = 1;
      g.beginPath();
      for (let d = -h; d < w + h; d += 8) {
        g.moveTo(d, 0);
        g.lineTo(d + h, h);
      }
      g.stroke();
      g.restore();

      g.font = '600 12px ui-sans-serif, system-ui, sans-serif';
      g.fillStyle = '#6a6a6a';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('?', w * 0.5, h * 0.5);
    } else {
      g.fillStyle = '#ffffff';
      g.fill();
      g.strokeStyle = highlight ? '#111111' : '#cccccc';
      g.lineWidth = highlight ? 2 : 1.25;
      g.stroke();

      const ink = card.red ? '#a83232' : '#111111';
      g.fillStyle = ink;
      g.font = `700 ${Math.max(12, Math.round(w * 0.28))}px ui-sans-serif, system-ui, sans-serif`;
      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.fillText(card.rank, 6, 5);

      g.font = `${Math.max(16, Math.round(w * 0.42))}px ui-sans-serif, system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(card.suit, w * 0.5, h * 0.58);
    }
    g.restore();
  }

  function updateCallFromPointer(x: number) {
    const t = clamp((x - barRect.x) / Math.max(1, barRect.w), 0, 1);
    applyCallAmount(10 + t * 110);
  }

  return {
    id: 'poker',
    init(ctx) {
      ctxInfo = ctx;
      computeLayout();
      evNeedle = calcEV();
    },
    resize(width, height, dpr) {
      ctxInfo.width = width;
      ctxInfo.height = height;
      ctxInfo.dpr = dpr;
      computeLayout();
    },
    setReducedMotion(reduced) {
      ctxInfo.reducedMotion = reduced;
      if (reduced) {
        if (turnRevealed) turnFlip = 1;
        if (riverRevealed) riverFlip = 1;
        evNeedle = calcEV();
        if (simActive) {
          startSim100();
        }
      }
    },
    update(dt) {
      if (ctxInfo.reducedMotion) {
        evNeedle = calcEV();
        return false;
      }

      let activeMotion = false;

      if (turnRevealed && turnFlip < 1) {
        turnFlip = Math.min(1, turnFlip + dt * 3.2);
        activeMotion = true;
      }
      if (riverRevealed && riverFlip < 1) {
        riverFlip = Math.min(1, riverFlip + dt * 3.0);
        activeMotion = true;
      }

      const targetEV = calcEV();
      if (Math.abs(evNeedle - targetEV) > 0.05) {
        evNeedle = lerp(evNeedle, targetEV, 1 - Math.exp(-dt * 12));
        activeMotion = true;
      } else {
        evNeedle = targetEV;
      }

      if (simActive) {
        activeMotion = true;
        simTimer += dt;
        const sc = currentScenario();
        const eq = exactEquity();
        const ev = calcEV(eq);
        while (simTimer >= 0.016 && simStep < 100) {
          simTimer -= 0.016;
          simStep++;
          const hit = Math.random() < eq;
          if (hit) simWins++;
          const prev = simActual[simActual.length - 1];
          simActual.push(prev + (hit ? sc.pot : -callAmount));
          simExpected.push(ev * simStep);
        }
        if (simStep >= 100) {
          simActive = false;
          const totalActual = simActual[simActual.length - 1];
          const totalExp = simExpected[simExpected.length - 1];
          ctxInfo.onCaptionChange(
            `100 hands (${simWins} hits): actual ${totalActual >= 0 ? '+' : '-'}$${Math.abs(Math.round(totalActual))} vs expected ${totalExp >= 0 ? '+' : '-'}$${Math.abs(Math.round(totalExp))}.`,
          );
        }
      }

      return activeMotion;
    },
    draw(g) {
      g.save();
      g.scale(ctxInfo.dpr, ctxInfo.dpr);
      g.clearRect(0, 0, ctxInfo.width, ctxInfo.height);

      const w = ctxInfo.width;
      const h = ctxInfo.height;
      const sc = currentScenario();

      // 5 board cards
      const turnCard = !turnRevealed ? null : turnHit ? sc.turnHitCard : sc.turnMissCard;
      const riverCard = !riverRevealed ? null : riverHit ? sc.riverHitCard : sc.riverMissCard;

      for (let i = 0; i < 3; i++) {
        drawCard(g, pad + i * (cardW + cardGap), boardY, cardW, cardH, sc.flop[i], 1);
      }
      drawCard(g, pad + 3 * (cardW + cardGap), boardY, cardW, cardH, turnCard, turnFlip, turnRevealed && turnHit);
      drawCard(g, pad + 4 * (cardW + cardGap), boardY, cardW, cardH, riverCard, riverFlip, riverRevealed && riverHit);

      // Hole cards on left + EV meter on right
      drawCard(g, pad, midY, holeW, holeH, sc.hole[0], 1);
      drawCard(g, pad + holeW + 8, midY, holeW, holeH, sc.hole[1], 1);

      const eq = exactEquity();
      const odds = potOdds();
      const ev = calcEV(eq);

      g.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.fillStyle = '#6a6a6a';
      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.fillText(`Pot $${sc.pot} · Call $${callAmount}`, meterX, midY - 2, meterW);

      const evSign = evNeedle >= 0 ? '+' : '-';
      g.font = '700 20px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.fillStyle = evNeedle >= 0 ? '#111111' : '#a83232';
      g.fillText(`${evSign}$${Math.abs(Math.round(evNeedle))} EV`, meterX, midY + 14, meterW);

      // Pot-odds slider track
      const barY = barRect.y;
      g.fillStyle = '#efefef';
      g.fillRect(barRect.x, barY + 6, barRect.w, 6);

      g.fillStyle = ev >= 0 ? 'rgba(17, 17, 17, 0.14)' : 'rgba(168, 50, 50, 0.18)';
      g.fillRect(barRect.x, barY + 6, barRect.w * clamp(eq, 0, 1), 6);

      // Equity threshold tick
      const eqX = barRect.x + barRect.w * clamp(eq, 0, 1);
      g.strokeStyle = '#111111';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(eqX, barY + 2);
      g.lineTo(eqX, barY + 16);
      g.stroke();

      // Draggable bet knob
      const betNorm = clamp((callAmount - 10) / 110, 0, 1);
      const knobX = barRect.x + barRect.w * betNorm;
      g.beginPath();
      g.arc(knobX, barY + 9, draggingBet ? 8 : 6.5, 0, Math.PI * 2);
      g.fillStyle = '#ffffff';
      g.fill();
      g.strokeStyle = ev >= 0 ? '#111111' : '#a83232';
      g.lineWidth = 2;
      g.stroke();

      g.font = '500 12px ui-sans-serif, system-ui, sans-serif';
      g.fillStyle = '#6a6a6a';
      g.textAlign = 'left';
      g.fillText(`Win ${Math.round(eq * 100)}%`, barRect.x, barY + 22, barRect.w * 0.5);
      g.textAlign = 'right';
      g.fillText(`Need ${Math.round(odds * 100)}%`, barRect.x + barRect.w, barY + 22, barRect.w * 0.5);

      // Bottom band with generous breathing room for 100-hand convergence chart or verdict
      if (simActual.length > 1) {
        const chartX = pad;
        const chartW = w - pad * 2;
        const chartY = footTop + 24;
        const chartH = Math.max(48, h - chartY - 12);

        let maxAbs = 200;
        for (let i = 0; i < simActual.length; i++) {
          maxAbs = Math.max(maxAbs, Math.abs(simActual[i]), Math.abs(simExpected[i]));
        }
        const zeroY = chartY + chartH * 0.5;

        g.strokeStyle = '#dddddd';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(chartX, zeroY);
        g.lineTo(chartX + chartW, zeroY);
        g.stroke();

        // Dashed expected value line
        g.save();
        g.setLineDash([4, 3]);
        g.strokeStyle = ev >= 0 ? '#6a6a6a' : '#a83232';
        g.lineWidth = 1.5;
        g.beginPath();
        for (let i = 0; i < simExpected.length; i++) {
          const px = chartX + (chartW * i) / 100;
          const py = zeroY - (simExpected[i] / maxAbs) * (chartH * 0.44);
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.stroke();
        g.restore();

        // Solid actual variance trace
        g.strokeStyle = '#111111';
        g.lineWidth = 1.6;
        g.beginPath();
        for (let i = 0; i < simActual.length; i++) {
          const px = chartX + (chartW * i) / 100;
          const py = zeroY - (simActual[i] / maxAbs) * (chartH * 0.44);
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.stroke();

        g.font = '500 12px ui-sans-serif, system-ui, sans-serif';
        g.textAlign = 'left';
        g.fillStyle = '#6a6a6a';
        g.fillText(`100 hands (${simStep}/100)`, chartX, footTop + 2, chartW * 0.5);
        g.textAlign = 'right';
        g.fillText('solid actual · dashed EV', chartX + chartW, footTop + 2, chartW * 0.55);
      } else if (verdictTitle) {
        g.fillStyle = verdictGood ? '#111111' : '#a83232';
        g.fillRect(pad, footTop + 14, 3, 24);

        g.font = '600 13px ui-sans-serif, system-ui, sans-serif';
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillStyle = '#111111';
        g.fillText(verdictTitle, pad + 12, footTop + 26, w - pad * 2 - 14);
      }

      g.restore();
    },
    onPointerDown(x, y) {
      if (
        x >= barRect.x - 16 &&
        x <= barRect.x + barRect.w + 16 &&
        y >= barRect.y - 14 &&
        y <= barRect.y + barRect.h + 16
      ) {
        draggingBet = true;
        updateCallFromPointer(x);
        return true;
      }

      if (
        x >= boardRect.x &&
        x <= boardRect.x + boardRect.w &&
        y >= boardRect.y &&
        y <= boardRect.y + boardRect.h
      ) {
        revealNextStreet();
        return true;
      }
      return false;
    },
    onPointerMove(x) {
      if (draggingBet) {
        updateCallFromPointer(x);
      }
    },
    onPointerUp() {
      draggingBet = false;
    },
    setParam(name, value) {
      if (name === 'call') {
        applyCallAmount(Number(value));
      }
    },
    triggerAction(action) {
      if (action === 'call') runDecision('call');
      else if (action === 'fold') runDecision('fold');
      else if (action === 'sim100') startSim100();
      else if (action === 'nextHand') loadScenario(scenarioIdx + 1);
    },
    getState() {
      return { call: callAmount };
    },
    destroy() {
      simActive = false;
    },
  };
}
