import { DishId, LayerInfo } from './types';
import { CookingStageApi, CookingStageCallbacks } from './scene';

const FALLBACK_LAYERS: Record<DishId, LayerInfo[]> = {
  lasagna: [
    { id: 'platter', name: 'Stoneware platter & makhani pool', tradition: 'Italian bakeware', baseY: 0, explodeY: 0 },
    { id: 'roti-1', name: 'Blistered whole-wheat roti', tradition: 'Indian', baseY: 0, explodeY: 1 },
    { id: 'makhani-1', name: 'Velvety paneer butter masala', tradition: 'North Indian', baseY: 0, explodeY: 2 },
    { id: 'roti-2', name: 'Layered roti pasta sheet', tradition: 'Indo-Italian', baseY: 0, explodeY: 3 },
    { id: 'makhani-2', name: 'Rose-kissed makhani & paneer', tradition: 'North Indian', baseY: 0, explodeY: 4 },
    { id: 'roti-3', name: 'Top whole-wheat roti sheet', tradition: 'Indian', baseY: 0, explodeY: 5 },
    { id: 'paneer-top', name: 'Broiled shredded paneer gratin', tradition: 'Indo-Italian', baseY: 0, explodeY: 6 },
    { id: 'garnish', name: 'Cilantro & dried rose petals', tradition: 'Indian', baseY: 0, explodeY: 7 },
  ],
  shakshuka: [
    { id: 'skillet', name: 'Seasoned cast-iron skillet', tradition: 'Maghrebi & Levantine', baseY: 0, explodeY: 0 },
    { id: 'sauce', name: 'Simmering tomato-onion base', tradition: 'North African shakshuka', baseY: 0, explodeY: 1 },
    { id: 'rajma', name: 'Spiced rajma kidney beans', tradition: 'North Indian', baseY: 0, explodeY: 2 },
    { id: 'tadka', name: 'Chili-ghee tadka tempering', tradition: 'Indian', baseY: 0, explodeY: 3 },
    { id: 'eggs', name: 'Poached skillet eggs', tradition: 'Shakshuka', baseY: 0, explodeY: 4 },
    { id: 'garnish', name: 'Cilantro & crushed chili', tradition: 'Fusion finish', baseY: 0, explodeY: 5 },
  ],
};

/**
 * Graceful non-WebGL editorial SVG cross-section fallback so all interactions,
 * layer inspection, and signature moments work even without GPU acceleration.
 */
export function mountCookingFallback(
  container: HTMLElement,
  callbacks: CookingStageCallbacks,
): CookingStageApi {
  let dish: DishId = 'lasagna';
  let explode = 0;
  let broiled = false;
  let eggsCracked = false;
  let focusedIdx = -1;

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 600 380');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Layered diagram of fusion cooking dish');
  svg.style.width = '100%';
  svg.style.height = '100%';
  svg.style.display = 'block';
  container.appendChild(svg);

  const render = () => {
    svg.replaceChildren();
    const layers = FALLBACK_LAYERS[dish].filter(
      (l) => l.id !== 'eggs' || eggsCracked,
    );
    const gap = 12 + explode * 28;
    const baseBottom = 315;

    const colors: Record<string, string> = {
      platter: '#eae4db',
      'roti-1': '#c78c49',
      'roti-2': '#c78c49',
      'roti-3': '#c78c49',
      'makhani-1': '#c84b1c',
      'makhani-2': '#c84b1c',
      'paneer-top': broiled ? '#c97b28' : '#f4ebd6',
      garnish: '#2f7a38',
      skillet: '#28282b',
      sauce: '#9c2812',
      rajma: '#631712',
      tadka: '#d94012',
      eggs: '#faf6ee',
    };

    layers.forEach((layer, idx) => {
      const y = baseBottom - idx * gap;
      const g = document.createElementNS(svgNS, 'g');
      g.style.cursor = 'pointer';

      const ell = document.createElementNS(svgNS, 'ellipse');
      ell.setAttribute('cx', '300');
      ell.setAttribute('cy', String(y));
      ell.setAttribute('rx', layer.id === 'platter' || layer.id === 'skillet' ? '168' : '138');
      ell.setAttribute('ry', layer.id === 'garnish' ? '14' : '22');
      ell.setAttribute('fill', colors[layer.id] || '#ddd');
      ell.setAttribute('stroke', idx === focusedIdx ? '#111111' : 'rgba(17,17,17,0.16)');
      ell.setAttribute('stroke-width', idx === focusedIdx ? '2' : '1');
      g.appendChild(ell);

      if (layer.id === 'eggs') {
        for (const ox of [-48, 48]) {
          const yolk = document.createElementNS(svgNS, 'circle');
          yolk.setAttribute('cx', String(300 + ox));
          yolk.setAttribute('cy', String(y - 2));
          yolk.setAttribute('r', '13');
          yolk.setAttribute('fill', '#f2930a');
          g.appendChild(yolk);
        }
      }

      g.addEventListener('pointerenter', () => {
        focusedIdx = idx;
        callbacks.onCalloutChange(layer);
        render();
      });
      g.addEventListener('pointerleave', () => {
        focusedIdx = -1;
        callbacks.onCalloutChange(null);
        render();
      });
      svg.appendChild(g);
    });
  };

  render();

  return {
    setDish(nextDish: DishId) {
      dish = nextDish;
      focusedIdx = -1;
      callbacks.onCalloutChange(null);
      callbacks.onActionStateChange(dish, false, dish === 'lasagna' ? broiled : eggsCracked);
      render();
    },
    setExplode(value: number) {
      explode = Math.max(0, Math.min(1, value));
      callbacks.onExplodeChange(explode);
      render();
    },
    triggerAction() {
      if (dish === 'lasagna') {
        broiled = !broiled;
        callbacks.onActionStateChange('lasagna', false, broiled);
        callbacks.onAnnounce(broiled ? 'Paneer broiled golden.' : 'Reset to fresh paneer.');
      } else {
        eggsCracked = !eggsCracked;
        callbacks.onActionStateChange('shakshuka', false, eggsCracked);
        callbacks.onAnnounce(eggsCracked ? 'Two poached eggs added to rajma shakshuka.' : 'Reset to simmering rajma shakshuka.');
      }
      render();
    },
    stepLayer(delta: number) {
      const active = FALLBACK_LAYERS[dish].filter((l) => l.id !== 'eggs' || eggsCracked);
      focusedIdx = focusedIdx === -1 ? (delta > 0 ? 0 : active.length - 1) : (focusedIdx + delta + active.length) % active.length;
      const layer = active[focusedIdx];
      callbacks.onCalloutChange(layer);
      callbacks.onAnnounce(`${layer.name}, ${layer.tradition}.`);
      render();
    },
    rotateBy() {
      // Static 2D fallback
    },
    getDish() {
      return dish;
    },
    getExplode() {
      return explode;
    },
    dispose() {
      svg.remove();
    },
  };
}
