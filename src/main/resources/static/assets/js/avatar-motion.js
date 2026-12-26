// Les mouvements de l'avatar : où il regarde, quand il cligne des yeux, comment son pied se balance (D-2.8).
// Le regard a 17 directions de gauche à droite et 9 de haut en bas. Au repos, il est au milieu.
const RIGHTMOST = 16;
const TOPMOST = 8;
const AHEAD = [8, 4];

/** Quand personne ne bouge la souris, le regard se promène : une direction, puis sa durée en secondes. */
const STROLL = [
  [8, 4, 3.4],
  [14, 3.4, 1.7],
  [8, 4, 2.8],
  [4.4, 4.6, 1.7],
  [8, 4, 3.2],
  [12, 5, 1.4],
];
/** Après le départ du doigt, le regard reste encore un peu où il est. */
const TOUCH_MEMORY = 2.6;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const mix = (from, to, share) => from + (to - from) * share;
/** Passe de 0 à 1 entre deux bornes, sans à-coup. */
const ease = (low, high, value) => {
  const share = clamp((value - low) / (high - low), 0, 1);
  return share * share * (3 - 2 * share);
};

/** La direction de la tête vers un point. Les mesures se comptent en largeurs d'image, depuis son coin en haut à gauche. */
const directionTo = (x, y) => {
  const unit = 18.6;
  const right = x * unit - 2.55;
  const up = 1.6 - y * unit;
  const distance = 10.5;
  const turn = (Math.atan2(right, distance) * 180) / Math.PI / 46;
  const tilt = (Math.atan2(up, Math.hypot(right, distance)) * 180) / Math.PI / 28;
  const effort = Math.hypot(turn, tilt);
  if (effort < 1e-4) {
    return AHEAD;
  }
  // La tête ne se tord pas : elle ralentit près de ses limites, surtout en haut à gauche.
  const limit = 0.97 - 0.24 * Math.max(0, (tilt - turn) / (Math.SQRT2 * effort));
  const share = (limit * Math.tanh(effort / limit)) / effort;
  return [clamp(AHEAD[0] + turn * share * 8, 0, RIGHTMOST), clamp(AHEAD[1] + tilt * share * 4, 0, TOPMOST)];
};

export const createMotion = () => {
  /** Le premier état est celui de l'image fixe. */
  const state = { time: 0, gazeX: AHEAD[0], gazeY: AHEAD[1], blink: 0, foot: 0 };
  const speed = { gazeX: 0, gazeY: 0 };
  let pointer = null;

  let step = 0;
  let stepTime = 0;
  let target = AHEAD;
  let targetChanged = 0;
  const strollOn = (elapsed) => {
    stepTime += elapsed;
    if (stepTime > STROLL[step][2]) {
      stepTime = 0;
      step = (step + 1) % STROLL.length;
    }
    return STROLL[step];
  };
  const turnHead = (elapsed) => {
    const isFollowing = pointer && (!pointer.isTouch || state.time - pointer.time < TOUCH_MEMORY);
    const [x, y] = isFollowing ? pointer.direction : strollOn(elapsed);
    if (Math.hypot(x - target[0], y - target[1]) > 0.06) {
      targetChanged = state.time;
    }
    target = [x, y];
    // Une fois arrivé, le regard se pose sur une image entière : elle est plus nette qu'un mélange.
    const rest = ease(0.1, 0.34, state.time - targetChanged);
    const goals = { gazeX: mix(x, Math.round(x), rest), gazeY: mix(y, Math.round(y), rest) };
    const stiffness = 7.4;
    for (const [name, goal] of Object.entries(goals)) {
      // Un ressort sans rebond.
      speed[name] += (stiffness * stiffness * (goal - state[name]) - 2 * stiffness * speed[name]) * elapsed;
      state[name] += speed[name] * elapsed;
      if (Math.abs(goal - state[name]) < 0.012 && Math.abs(speed[name]) < 0.05) {
        state[name] = goal;
        speed[name] = 0;
      }
    }
    state.gazeX = clamp(state.gazeX, 0, RIGHTMOST);
    state.gazeY = clamp(state.gazeY, 0, TOPMOST);
  };

  let untilBlink = 2;
  let blinkTime = null;
  const blink = (elapsed) => {
    const isSteady = [state.gazeX, state.gazeY].every((value) => Math.abs(value - Math.round(value)) < 0.02);
    if (blinkTime === null) {
      untilBlink -= elapsed;
      if (untilBlink < 0 && isSteady) {
        blinkTime = 0;
        untilBlink = 2.4 + Math.random() * 3.8;
      }
      return;
    }
    blinkTime += elapsed;
    if (blinkTime > 0.24 || !isSteady) {
      blinkTime = null;
      state.blink = 0;
    } else {
      state.blink = ease(0, 0.06, blinkTime) * (1 - ease(0.1, 0.22, blinkTime));
    }
  };

  /** Le pied se balance lentement, avec des pauses. */
  let swing = 0;
  const swingFoot = (elapsed) => {
    const { time } = state;
    const strength = 0.42 + 0.58 * ease(-0.35, 0.55, Math.sin(time * 0.61 + 0.4) + 0.3 * Math.sin(time * 0.23));
    swing += (strength - swing) * Math.min(1, elapsed * 1.6);
    state.foot = clamp(swing * (0.8 * Math.sin(time * 2.35) + 0.2 * Math.sin(time * 3.9 + 1.1)), -1, 1);
  };

  return {
    state,
    /** Avance le temps par petits pas : le mouvement est le même sur un appareil rapide ou lent. */
    advance(elapsed) {
      const count = Math.ceil(elapsed / 0.0125);
      for (let i = 0; i < count; i++) {
        const part = elapsed / count;
        state.time += part;
        turnHead(part);
        blink(part);
        swingFoot(part);
      }
    },
    lookAt(x, y, isTouch) {
      pointer = { direction: directionTo(x, y), isTouch, time: state.time };
    },
    lookAway() {
      pointer = null;
    },
  };
};
