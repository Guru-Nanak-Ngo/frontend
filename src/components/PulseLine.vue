<script setup lang="ts">
/**
 * Decorative heartbeat (ECG) line with a pulse travelling across it.
 * Inline SVG and CSS only: no assets or network. Hidden from screen readers.
 * Stops moving when the user prefers reduced motion.
 */
defineProps<{ speed?: string }>()

// One heartbeat: flat line, P wave, QRS spike, T wave, flat. Repeated three times across 600 units.
const beat = (x: number) =>
  `L${x + 40},40 Q${x + 50},32 ${x + 60},40 L${x + 80},40 L${x + 88},48 L${x + 98},6 L${x + 108},62 L${x + 116},40 L${x + 136},40 Q${x + 152},26 ${x + 168},40 L${x + 200},40`
const path = `M0,40 ${beat(0)} ${beat(200)} ${beat(400)}`
</script>

<template>
  <div class="pulse" aria-hidden="true" :style="speed ? { '--pulse-speed': speed } : undefined">
    <svg viewBox="0 0 600 70" preserveAspectRatio="none" focusable="false">
      <path class="trace" :d="path" pathLength="1000" />
      <path class="beam" :d="path" pathLength="1000" />
    </svg>
  </div>
</template>

<style scoped>
.pulse {
  --pulse-speed: 3.2s;
  width: 100%;
  height: 4.5rem;
}

svg {
  width: 100%;
  height: 100%;
  overflow: visible;
}

path {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}

/* Faint full trace, like the monitor grid line. */
.trace {
  stroke: rgba(255, 255, 255, 0.22);
  stroke-width: 2;
}

/* Bright segment that sweeps left to right. */
.beam {
  stroke: var(--color-accent);
  stroke-width: 3;
  stroke-dasharray: 160 840;
  stroke-dashoffset: 1000;
  filter: drop-shadow(0 0 4px rgba(250, 207, 7, 0.9));
  animation: sweep var(--pulse-speed) linear infinite;
}

@keyframes sweep {
  from {
    stroke-dashoffset: 1000;
  }
  to {
    stroke-dashoffset: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .beam {
    animation: none;
    stroke-dasharray: none;
    stroke-dashoffset: 0;
    opacity: 0.8;
  }
}
</style>
