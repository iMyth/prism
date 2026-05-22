<template>
  <div class="animated-bg">
    <div class="blob blob-1" />
    <div class="blob blob-2" />
    <div class="blob blob-3" />
    <div class="grid-overlay" />
  </div>
</template>

<style scoped>
.animated-bg {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: var(--bg-primary);
  z-index: 0;
}

.blob {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  opacity: 0.15;
}

.blob-1 {
  width: 500px;
  height: 500px;
  top: -10%;
  left: -5%;
  background: radial-gradient(circle, #6366f1, #4f46e5);
  animation: float-1 22s ease-in-out infinite;
}

.blob-2 {
  width: 400px;
  height: 400px;
  top: 40%;
  right: -5%;
  background: radial-gradient(circle, #8b5cf6, #7c3aed);
  animation: float-2 25s ease-in-out infinite;
}

.blob-3 {
  width: 350px;
  height: 350px;
  bottom: -5%;
  left: 30%;
  background: radial-gradient(circle, #22d3ee, #06b6d4);
  animation: float-3 20s ease-in-out infinite;
}

.grid-overlay {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(255, 255, 255, 0.015) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.015) 1px, transparent 1px);
  background-size: 60px 60px;
}
</style>
