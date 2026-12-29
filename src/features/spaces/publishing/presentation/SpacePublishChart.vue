<script setup lang="ts">
import { useMutationObserver } from "@vueuse/core";
import {
  CategoryScale,
  Chart,
  type ChartConfiguration,
  Filler,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";
import { onBeforeUnmount, onMounted, shallowRef, watch } from "vue";

Chart.register(LineController, LineElement, PointElement, CategoryScale, LinearScale, Filler, Tooltip);

const props = defineProps<{
  config: ChartConfiguration<"line">;
}>();

const emit = defineEmits<{
  themeChange: [];
}>();

const canvasEl = shallowRef<HTMLCanvasElement | null>(null);
let instance: Chart<"line"> | null = null;

function mountChart() {
  if (!canvasEl.value) return;
  instance?.destroy();
  instance = new Chart(canvasEl.value, props.config);
}

function syncChart() {
  if (!instance) {
    mountChart();
    return;
  }
  instance.data = props.config.data;
  if (props.config.options) instance.options = props.config.options;
  instance.update();
}

onMounted(mountChart);
watch(() => props.config, syncChart);

useMutationObserver(
  () => document.documentElement,
  () => emit("themeChange"),
  { attributes: true, attributeFilter: ["data-theme", "data-text-size"] },
);

onBeforeUnmount(() => {
  instance?.destroy();
  instance = null;
});
</script>

<template>
  <div class="relative size-full min-h-0">
    <canvas ref="canvasEl" />
  </div>
</template>
