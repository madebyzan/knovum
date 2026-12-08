import { defineStore } from "pinia";

import { createSpaceMediaState } from "./media-state";

export const useSpacePlaybackStore = defineStore("spaces-playback", () => createSpaceMediaState());
