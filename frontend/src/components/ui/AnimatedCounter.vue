<template>
  <span class="animated-counter" :style="{ color: color }">{{ displayValue }}</span>
</template>

<script setup>
import { ref, watch, onMounted } from 'vue';

const props = defineProps({
  value: { type: Number, default: 0 },
  duration: { type: Number, default: 1500 },
  prefix: { type: String, default: '' },
  suffix: { type: String, default: '' },
  color: { type: String, default: undefined },
});

const displayValue = ref(props.prefix + '0' + props.suffix);

function formatNumber(num) {
  if (num >= 1000000) {
    return (num / 1000000).toFixed(1) + 'M';
  }
  if (num >= 10000) {
    return (num / 1000).toFixed(1) + 'K';
  }
  return num.toLocaleString();
}

function animateTo(target) {
  const startTime = performance.now();
  const startValue = 0;

  function update(currentTime) {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / props.duration, 1);

    // Ease out cubic
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(startValue + (target - startValue) * eased);

    displayValue.value = props.prefix + formatNumber(current) + props.suffix;

    if (progress < 1) {
      requestAnimationFrame(update);
    }
  }

  requestAnimationFrame(update);
}

onMounted(() => {
  if (props.value > 0) {
    animateTo(props.value);
  }
});

watch(() => props.value, (newVal) => {
  if (newVal > 0) {
    animateTo(newVal);
  }
});
</script>

<style scoped>
.animated-counter {
  font-variant-numeric: tabular-nums;
  font-feature-settings: 'tnum';
  letter-spacing: -0.02em;
}
</style>
