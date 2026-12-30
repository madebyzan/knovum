<script setup lang="ts">
import {
  injectTooltipProviderContext,
  TooltipContent,
  TooltipPortal,
  TooltipProvider,
  TooltipRoot,
  TooltipTrigger,
  useForwardExpose,
} from "reka-ui";
import { shallowRef, useAttrs, watch, type FunctionalComponent, type HTMLAttributes } from "vue";

import { cn } from "./cn";
import { OVERLAY_LAYER_CLASSES, POPUP_ANIMATE_CLASSES } from "./ui-classes";
import UiKbd from "./UiKbd.vue";

defineOptions({ inheritAttrs: false });

const Passthrough: FunctionalComponent = (_, { slots }) => slots.default?.();

const props = withDefaults(
  defineProps<{
    text: string;
    disabled?: boolean | undefined;
    shortcut?: string | undefined;
    side?: "top" | "right" | "bottom" | "left" | undefined;
    class?: HTMLAttributes["class"];
  }>(),
  {
    disabled: false,
    side: "right",
  },
);

const attrs = useAttrs();
const { forwardRef } = useForwardExpose();
const open = shallowRef(false);
// Inherit the application-wide TooltipProvider so sibling tooltips share skip-delay-duration;
// fall back to a local provider only in isolated component mounts (e.g. unit tests).
const hasProvider = injectTooltipProviderContext(null) !== null;
const ProviderHost = hasProvider ? Passthrough : TooltipProvider;
const providerProps = hasProvider ? {} : { delayDuration: 300, skipDelayDuration: 100 };

// The root keeps an open tooltip mounted when it becomes disabled, and the trigger drops its
// listeners at the same time, so nothing else would close it.
watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) open.value = false;
  },
);
</script>

<template>
  <component :is="ProviderHost" v-bind="providerProps">
    <TooltipRoot v-model:open="open" :ignore-non-keyboard-focus="true" :disabled="disabled">
      <TooltipTrigger :ref="forwardRef" as-child v-bind="attrs"><slot /></TooltipTrigger>
      <TooltipPortal>
        <TooltipContent
          :side="side"
          :side-offset="6"
          :collision-padding="8"
          avoid-collisions
          :class="
            cn(
              POPUP_ANIMATE_CLASSES,
              OVERLAY_LAYER_CLASSES.tooltip,
              'pointer-events-none rounded-full bg-surface-inverse px-2.5 py-1 text-caption font-medium text-fg-inverse shadow-control duration-100 ease-standard select-none',
              props.class,
            )
          "
        >
          <span class="flex items-center gap-1.5">
            <span>{{ text }}</span>
            <UiKbd
              v-if="shortcut"
              :shortcut="shortcut"
              variant="subtle"
              class="min-w-0 rounded-full bg-fg-inverse/16 px-1.5 py-0.5 text-caption-sm font-medium text-fg-inverse/85"
            />
          </span>
        </TooltipContent>
      </TooltipPortal>
    </TooltipRoot>
  </component>
</template>
