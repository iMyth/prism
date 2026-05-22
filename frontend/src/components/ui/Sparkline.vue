<template>
  <svg
    :width="width"
    :height="height"
    viewBox="0 0 200 50"
    preserveAspectRatio="none"
    class="sparkline"
  >
    <defs>
      <linearGradient :id="gradientId" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" :stop-color="color" stop-opacity="0.3" />
        <stop offset="100%" :stop-color="color" stop-opacity="0" />
      </linearGradient>
    </defs>
    <!-- Area fill -->
    <path
      :d="areaPath"
      :fill="`url(#${gradientId})`"
      class="sparkline-area"
    />
    <!-- Line -->
    <path
      :d="linePath"
      fill="none"
      :stroke="color"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="sparkline-line"
      :style="{ strokeDasharray: totalLength, strokeDashoffset: totalLength }"
    />
    <!-- End dot -->
    <circle
      v-if="points.length > 0"
      :cx="points[points.length - 1]?.x"
      :cy="points[points.length - 1]?.y"
      r="3"
      :fill="color"
      class="sparkline-dot"
    />
  </svg>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  data: { type: Array, default: () => [] },
  width: { type: [Number, String], default: '100%' },
  height: { type: [Number, String], default: 50 },
  color: { type: String, default: '#6366f1' },
});

const gradientId = computed(() => `sparkline-grad-${Math.random().toString(36).slice(2, 8)}`);

const points = computed(() => {
  if (!props.data.length) return [];

  const padding = 4;
  const w = 200 - padding * 2;
  const h = 50 - padding * 2;
  const max = Math.max(...props.data, 1);
  const min = Math.min(...props.data, 0);
  const range = max - min || 1;

  return props.data.map((val, i) => ({
    x: padding + (i / Math.max(props.data.length - 1, 1)) * w,
    y: padding + h - ((val - min) / range) * h,
  }));
});

const linePath = computed(() => {
  if (points.value.length < 2) return '';

  const pts = points.value;
  let d = `M ${pts[0].x} ${pts[0].y}`;

  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const cpx1 = prev.x + (curr.x - prev.x) * 0.4;
    const cpx2 = prev.x + (curr.x - prev.x) * 0.6;
    d += ` C ${cpx1} ${prev.y}, ${cpx2} ${curr.y}, ${curr.x} ${curr.y}`;
  }

  return d;
});

const areaPath = computed(() => {
  if (points.value.length < 2) return '';

  const pts = points.value;
  let d = `M ${pts[0].x} 50 L ${pts[0].x} ${pts[0].y}`;

  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const cpx1 = prev.x + (curr.x - prev.x) * 0.4;
    const cpx2 = prev.x + (curr.x - prev.x) * 0.6;
    d += ` C ${cpx1} ${prev.y}, ${cpx2} ${curr.y}, ${curr.x} ${curr.y}`;
  }

  d += ` L ${pts[pts.length - 1].x} 50 Z`;
  return d;
});

const totalLength = computed(() => {
  // Approximate path length for animation
  return points.value.length * 60;
});
</script>

<style scoped>
.sparkline {
  display: block;
}

.sparkline-line {
  animation: draw-line 1.5s cubic-bezier(0.16, 1, 0.3, 1) forwards;
  animation-delay: 0.3s;
}

.sparkline-area {
  opacity: 0;
  animation: fade-in-area 0.8s ease forwards;
  animation-delay: 1s;
}

.sparkline-dot {
  opacity: 0;
  animation: scale-pop 0.3s ease forwards;
  animation-delay: 1.5s;
}

@keyframes fade-in-area {
  to { opacity: 1; }
}
</style>
