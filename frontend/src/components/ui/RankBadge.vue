<template>
  <div class="rank-badge" :class="rankClass" :title="rankTitle">
    <span v-if="rank <= 3" class="rank-medal">
      <span class="medal-icon">{{ medalEmoji }}</span>
    </span>
    <span v-else class="rank-number">#{{ rank }}</span>
  </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  rank: { type: Number, required: true },
});

const rankClass = computed(() => {
  if (props.rank === 1) return 'rank--gold';
  if (props.rank === 2) return 'rank--silver';
  if (props.rank === 3) return 'rank--bronze';
  return 'rank--default';
});

const rankTitle = computed(() => {
  if (props.rank === 1) return '1st Place';
  if (props.rank === 2) return '2nd Place';
  if (props.rank === 3) return '3rd Place';
  return `#${props.rank}`;
});

const medalEmoji = computed(() => {
  if (props.rank === 1) return '🥇';
  if (props.rank === 2) return '🥈';
  if (props.rank === 3) return '🥉';
  return '';
});
</script>

<style scoped>
.rank-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
  height: 28px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
}

.rank--gold {
  background: rgba(251, 191, 36, 0.12);
  border: 1px solid rgba(251, 191, 36, 0.25);
}

.rank--silver {
  background: rgba(148, 163, 184, 0.12);
  border: 1px solid rgba(148, 163, 184, 0.25);
}

.rank--bronze {
  background: rgba(217, 119, 6, 0.12);
  border: 1px solid rgba(217, 119, 6, 0.25);
}

.rank--default {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  color: var(--text-muted);
}

.medal-icon {
  font-size: 16px;
}

.rank-number {
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
</style>
