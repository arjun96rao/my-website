import { clamp, lerp, type LabContext, type LabInstance } from '../types';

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
    outsCount: 9, // 9 remaining hearts (~35% with 2 cards to come, ~19.6% with 1)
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
    outsCount: 8, // 4 Queens + 4 Sevens (~31.5% with 2 cards)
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
    outsCount: 15, // Monster 54% draw!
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
    outsCount: 4, // Only 4 Jacks (~16.5% with 2 cards)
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
    height: 360,
    dpr: 1,
    reducedMotion: false,
    onStatusChange: () => {},
  };

  let scenarioIdx = 0;
  let callAmount = SCENARIOS[0].defaultCall;
  let street: 'flop' | 'turn' | 'river' = 'flop';
  let decision: 'none' | 'call' | 'fold' = 'none';
  let decisionWasPlusEV = true;

  let turnHit = false;
  let riverHit = false;
  let turnFlip = 0;
  let riverFlip = 0;
  let evNeedle = 0;

  let verdictTitle = '';
  let verdictTone: 'good' | 'bad' | 'neutral' = 'neutral';

  // Monte Carlo 100x burst trace
  let simActive = false;
  let simStep = 0;
  let simTimer = 0;
  let simActual: number[] = [];
  let simExpected: number[] = [];
  let simWins = 0;

  // Interactive pot-odds slider on canvas
  let draggingBet = false;
  let barRect = { x: 24, y: 210, w: 300, h: 20 };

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
    // Exact combinatorial probability of hitting at least 1 out on turn or river (47 unseen)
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

  function emitStatus() {
    const ev = calcEV();
    const sign = ev >= 0 ? '+' : '-';
    if (decision !== 'none' && verdictTitle) {
      const color = verdictTone === 'good' ? '#248a52' : verdictTone === 'bad' ? '#b83232' : '#6a6a6a';
      ctxInfo.onStatusChange(verdictTitle, color);
      return;
    }
    const eqPct = Math.round(exactEquity() * 100);
    const oddsPct = Math.round(potOdds() * 100);
    ctxInfo.onStatusChange(
      `${currentScenario().name} · Equity ${eqPct}% vs Need ${oddsPct}% · EV ${sign}$${Math.abs(Math.round(ev))}`,
      ev >= 0 ? '#248a52' : '#b83232',
    );
  }

  function loadScenario(idx: number) {
    scenarioIdx = ((idx % SCENARIOS.length) + SCENARIOS.length) % SCENARIOS.length;
    callAmount = currentScenario().defaultCall;
    resetHand();
  }

  function resetHand() {
    street = 'flop';
    decision = 'none';
    turnHit = false;
    riverHit = false;
    turnFlip = 0;
    riverFlip = 0;
    verdictTitle = '';
    verdictTone = 'neutral';
    simActive = false;
    simActual = [];
    simExpected = [];
    simStep = 0;
    simWins = 0;
    emitStatus();
  }

  function runDecision(choice: 'call' | 'fold') {
    if (street === 'river' && decision !== 'none') {
      loadScenario(scenarioIdx + 1);
      return;
    }

    const sc = currentScenario();
    const evAtDecision = calcEV();
    decision = choice;
    decisionWasPlusEV = evAtDecision >= 0;

    // Sample genuine probabilistic runout from the remaining deck
    const pTurn = sc.outsCount / 47;
    const pRiver = sc.outsCount / 46;
    turnHit = Math.random() < pTurn;
    riverHit = !turnHit && Math.random() < pRiver;
    const won = turnHit || riverHit;

    street = 'river';
    turnFlip = ctxInfo.reducedMotion ? 1 : 0.01;
    riverFlip = ctxInfo.reducedMotion ? 1 : -0.35;

    if (choice === 'call') {
      if (decisionWasPlusEV && won) {
        verdictTitle = 'Good bet, won: +EV call paid off';
        verdictTone = 'good';
      } else if (decisionWasPlusEV && !won) {
        verdictTitle = 'Good bet, bad luck: still the right call';
        verdictTone = 'good';
      } else if (!decisionWasPlusEV && won) {
        verdictTitle = 'Bad bet, bailed out: lucky river hides -EV';
        verdictTone = 'bad';
      } else {
        verdictTitle = 'Bad bet, lost: pot odds were too steep';
        verdictTone = 'bad';
      }
    } else {
      if (!decisionWasPlusEV) {
        verdictTitle = won
          ? 'Disciplined fold: right math even if it hit'
          : 'Disciplined fold: dodged a -EV spot';
        verdictTone = 'good';
      } else {
        verdictTitle = 'Tight fold: gave up positive expected value';
        verdictTone = 'bad';
      }
    }
    emitStatus();
  }

  function revealNextStreet() {
    const sc = currentScenario();
    if (street === 'flop') {
      turnHit = Math.random() < sc.outsCount / 47;
      street = 'turn';
      turnFlip = ctxInfo.reducedMotion ? 1 : 0.01;
      emitStatus();
    } else if (street === 'turn') {
      riverHit = !turnHit && Math.random() < sc.outsCount / 46;
      street = 'river';
      riverFlip = ctxInfo.reducedMotion ? 1 : 0.01;
      emitStatus();
    } else {
      loadScenario(scenarioIdx + 1);
    }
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
      ctxInfo.onStatusChange(
        `100 hands: Actual ${running >= 0 ? '+' : '-'}$${Math.abs(Math.round(running))} vs Expected ${ev * 100 >= 0 ? '+' : '-'}$${Math.abs(Math.round(ev * 100))}`,
        ev >= 0 ? '#248a52' : '#b83232',
      );
    }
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
    const scaleX = card === null ? 1 : Math.max(0.06, Math.abs(Math.cos(p * Math.PI)));

    g.save();
    g.translate(x + w * 0.5, y + h * 0.5);
    g.scale(scaleX, 1);
    g.translate(-w * 0.5, -h * 0.5);

    // Rounded rect path
    const r = 6;
    g.beginPath();
    g.roundRect(0, 0, w, h, r);

    if (!faceUp) {
      // Clean editorial card back
      g.fillStyle = '#fafafa';
      g.fill();
      g.strokeStyle = '#c8c8c8';
      g.lineWidth = 1.25;
      g.stroke();

      // Minimal diagonal hairline crosshatch
      g.save();
      g.clip();
      g.strokeStyle = '#e5e5e5';
      g.lineWidth = 1;
      for (let d = -h; d < w + h; d += 8) {
        g.beginPath();
        g.moveTo(d, 0);
        g.lineTo(d + h, h);
        g.stroke();
      }
      g.restore();

      g.font = '600 11px ui-sans-serif, system-ui, sans-serif';
      g.fillStyle = '#999999';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('?', w * 0.5, h * 0.5);
    } else {
      g.fillStyle = '#ffffff';
      g.fill();
      g.strokeStyle = highlight ? '#248a52' : '#111111';
      g.lineWidth = highlight ? 1.8 : 1.25;
      g.stroke();

      const ink = card.red ? '#c93838' : '#111111';
      g.fillStyle = ink;
      g.font = `700 ${Math.round(w * 0.3)}px ui-sans-serif, system-ui, sans-serif`;
      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.fillText(card.rank, 6, 5);

      g.font = `${Math.round(w * 0.42)}px ui-sans-serif, system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(card.suit, w * 0.5, h * 0.58);
    }
    g.restore();
  }

  function updateCallFromPointer(x: number) {
    const t = clamp((x - barRect.x) / Math.max(1, barRect.w), 0, 1);
    const next = Math.round((10 + t * 110) / 5) * 5;
    if (next !== callAmount) {
      callAmount = next;
      if (street === 'river' && decision !== 'none') {
        resetHand();
      } else {
        emitStatus();
      }
    }
  }

  return {
    id: 'poker',
    init(ctx) {
      ctxInfo = ctx;
      evNeedle = calcEV();
      emitStatus();
    },
    resize(width, height, dpr) {
      ctxInfo.width = width;
      ctxInfo.height = height;
      ctxInfo.dpr = dpr;
    },
    update(dt) {
      if (street === 'turn' || street === 'river') {
        turnFlip = Math.min(1, turnFlip + dt * 3.2);
      }
      if (street === 'river') {
        riverFlip = Math.min(1, riverFlip + dt * 3.0);
      }

      const targetEV = calcEV();
      evNeedle = ctxInfo.reducedMotion
        ? targetEV
        : lerp(evNeedle, targetEV, 1 - Math.exp(-dt * 11));

      if (simActive) {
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
          ctxInfo.onStatusChange(
            `100 hands (${simWins} hits): Actual ${totalActual >= 0 ? '+' : '-'}$${Math.abs(Math.round(totalActual))} vs EV ${totalExp >= 0 ? '+' : '-'}$${Math.abs(Math.round(totalExp))}`,
            ev >= 0 ? '#248a52' : '#b83232',
          );
        }
      }
    },
    draw(g) {
      g.save();
      g.scale(ctxInfo.dpr, ctxInfo.dpr);
      g.clearRect(0, 0, ctxInfo.width, ctxInfo.height);

      const w = ctxInfo.width;
      const h = ctxInfo.height;
      const sc = currentScenario();
      const pad = w < 420 ? 14 : 24;

      // Responsive card dimensions
      const maxCardW = Math.floor((w - pad * 2 - 42) / 5.4);
      const cardW = clamp(maxCardW, 44, 62);
      const cardH = Math.round(cardW * 1.38);
      const gap = clamp(Math.round(cardW * 0.16), 6, 11);

      // Top section labels
      g.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.fillStyle = '#767676';
      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.fillText('BOARD (FLOP · TURN · RIVER)', pad, 14);

      // 5 board cards
      const boardY = 30;
      const turnCard = street === 'flop' ? null : turnHit ? sc.turnHitCard : sc.turnMissCard;
      const riverCard = street !== 'river' ? null : riverHit ? sc.riverHitCard : sc.riverMissCard;

      for (let i = 0; i < 3; i++) {
        drawCard(g, pad + i * (cardW + gap), boardY, cardW, cardH, sc.flop[i], 1);
      }
      drawCard(g, pad + 3 * (cardW + gap), boardY, cardW, cardH, turnCard, turnFlip, street !== 'flop' && turnHit);
      drawCard(g, pad + 4 * (cardW + gap), boardY, cardW, cardH, riverCard, riverFlip, street === 'river' && riverHit);

      // Middle row: Your 2 hole cards on left + EV meter on right
      const midY = boardY + cardH + 22;
      g.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.fillStyle = '#767676';
      g.fillText('YOUR HAND', pad, midY - 14);

      const holeW = Math.round(cardW * 0.9);
      const holeH = Math.round(cardH * 0.9);
      drawCard(g, pad, midY, holeW, holeH, sc.hole[0], 1);
      drawCard(g, pad + holeW + 8, midY, holeW, holeH, sc.hole[1], 1);

      // Right of hole cards: Interactive Pot-Odds & EV gauge
      const meterX = pad + holeW * 2 + 24;
      const meterW = Math.max(120, w - meterX - pad);

      const eq = exactEquity();
      const odds = potOdds();
      const ev = calcEV(eq);

      g.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.fillStyle = '#767676';
      g.textAlign = 'left';
      g.fillText(`POT $${sc.pot}  ·  CALL $${callAmount}`, meterX, midY - 14);

      // EV headline number
      const evSign = evNeedle >= 0 ? '+' : '-';
      g.font = '700 20px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.fillStyle = evNeedle >= 0 ? '#248a52' : '#b83232';
      g.fillText(`${evSign}$${Math.abs(Math.round(evNeedle))} EV`, meterX, midY + 1);

      // Equity vs Pot Odds compact ratio bar
      const barY = midY + 34;
      barRect = { x: meterX, y: barY, w: meterW, h: 18 };

      // Track
      g.fillStyle = '#f0f0f0';
      g.fillRect(meterX, barY + 5, meterW, 7);

      // Fill up to equity
      g.fillStyle = ev >= 0 ? 'rgba(36, 138, 82, 0.25)' : 'rgba(184, 50, 50, 0.2)';
      g.fillRect(meterX, barY + 5, meterW * clamp(eq, 0, 1), 7);

      // Equity marker tick
      const eqX = meterX + meterW * clamp(eq, 0, 1);
      g.strokeStyle = '#111111';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(eqX, barY + 2);
      g.lineTo(eqX, barY + 15);
      g.stroke();

      // Draggable Bet-Size knob (mapped 10..120)
      const betNorm = clamp((callAmount - 10) / 110, 0, 1);
      const knobX = meterX + meterW * betNorm;
      g.beginPath();
      g.arc(knobX, barY + 8.5, draggingBet ? 7.5 : 6, 0, Math.PI * 2);
      g.fillStyle = '#ffffff';
      g.fill();
      g.strokeStyle = ev >= 0 ? '#248a52' : '#b83232';
      g.lineWidth = 2;
      g.stroke();

      g.font = '500 10px ui-sans-serif, system-ui, sans-serif';
      g.fillStyle = '#6a6a6a';
      g.textAlign = 'left';
      g.fillText(`Win equity ${Math.round(eq * 100)}%`, meterX, barY + 22);
      g.textAlign = 'right';
      g.fillText(`Need ${Math.round(odds * 100)}%`, meterX + meterW, barY + 22);

      // Bottom band: Either Monte Carlo 100x convergence chart OR Decision Quality Verdict
      const footTop = Math.max(midY + holeH + 18, h - 86);
      const footH = h - footTop - 12;

      g.strokeStyle = '#e5e5e5';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(pad, footTop - 4);
      g.lineTo(w - pad, footTop - 4);
      g.stroke();

      if (simActual.length > 1) {
        // Draw 100-hand Monte Carlo variance vs Expected Value curve
        const chartX = pad;
        const chartW = w - pad * 2;
        const chartY = footTop + 14;
        const chartH = Math.max(36, footH - 18);

        let maxAbs = 200;
        for (let i = 0; i < simActual.length; i++) {
          maxAbs = Math.max(maxAbs, Math.abs(simActual[i]), Math.abs(simExpected[i]));
        }
        const zeroY = chartY + chartH * 0.5;

        // Zero line
        g.strokeStyle = '#e2e2e2';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(chartX, zeroY);
        g.lineTo(chartX + chartW, zeroY);
        g.stroke();

        // Smooth dashed Expected Value line
        g.save();
        g.setLineDash([4, 3]);
        g.strokeStyle = ev >= 0 ? '#248a52' : '#b83232';
        g.lineWidth = 1.5;
        g.beginPath();
        for (let i = 0; i < simExpected.length; i++) {
          const px = chartX + (chartW * i) / 100;
          const py = zeroY - (simExpected[i] / maxAbs) * (chartH * 0.45);
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.stroke();
        g.restore();

        // Actual jagged variance trace
        g.strokeStyle = '#111111';
        g.lineWidth = 1.6;
        g.beginPath();
        for (let i = 0; i < simActual.length; i++) {
          const px = chartX + (chartW * i) / 100;
          const py = zeroY - (simActual[i] / maxAbs) * (chartH * 0.45);
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.stroke();

        g.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        g.textAlign = 'left';
        g.fillStyle = '#111111';
        g.fillText(`100x SIM (${simStep}/100) · solid = actual · dashed = EV`, chartX, footTop);
      } else if (verdictTitle) {
        // Editorial stamp separating Decision Quality from Short-Term Outcome
        const badgeColor = verdictTone === 'good' ? '#248a52' : '#b83232';
        g.fillStyle = badgeColor;
        g.fillRect(pad, footTop + 8, 3, 36);

        g.font = '600 13px ui-sans-serif, system-ui, sans-serif';
        g.textAlign = 'left';
        g.fillStyle = '#111111';
        g.fillText(verdictTitle, pad + 12, footTop + 9, w - pad * 2 - 14);

        g.font = '400 11.5px ui-sans-serif, system-ui, sans-serif';
        g.fillStyle = '#6a6a6a';
        g.fillText(
          'Short-term luck swings. Over 100 hands, results follow EV.',
          pad + 12,
          footTop + 28,
          w - pad * 2 - 14,
        );
      } else {
        g.font = '400 11.5px ui-sans-serif, system-ui, sans-serif';
        g.textAlign = 'left';
        g.fillStyle = '#6a6a6a';
        g.fillText(
          'Drag the bet knob or tap a face-down card to watch EV shift.',
          pad,
          footTop + 14,
          w - pad * 2,
        );
      }

      g.restore();
    },
    onPointerDown(x, y) {
      // Check pot-odds slider
      if (
        x >= barRect.x - 14 &&
        x <= barRect.x + barRect.w + 14 &&
        y >= barRect.y - 12 &&
        y <= barRect.y + barRect.h + 14
      ) {
        draggingBet = true;
        updateCallFromPointer(x);
        return true;
      }

      // Clicking the top board area deals the next street
      if (y >= 20 && y <= 135) {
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
        callAmount = clamp(Math.round(Number(value)), 10, 120);
        emitStatus();
      }
    },
    triggerAction(action) {
      if (action === 'call') runDecision('call');
      else if (action === 'fold') runDecision('fold');
      else if (action === 'sim100') startSim100();
      else if (action === 'nextHand') loadScenario(scenarioIdx + 1);
    },
    getState() {
      return { call: callAmount, scenario: currentScenario().name };
    },
    destroy() {
      simActive = false;
    },
  };
}
