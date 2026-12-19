import { shallowRef } from "vue";

import { logDesktopError } from "../../../../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../../../../foundation/errors/error-format";

export interface AudioInputDeviceOption {
  deviceId: string;
  label: string;
}

async function listAudioInputDevices(): Promise<AudioInputDeviceOption[]> {
  let devices: MediaDeviceInfo[];
  try {
    devices = await navigator.mediaDevices.enumerateDevices();
  } catch (cause) {
    void logDesktopError(`Audio input enumeration failed: ${formatErrorDiagnostic(cause)}`);
    throw cause;
  }
  return devices
    .filter((device) => device.kind === "audioinput" && device.deviceId)
    .map((device) => ({ deviceId: device.deviceId, label: device.label.trim() }));
}

export function useAudioInputDevices() {
  const inputDevices = shallowRef<AudioInputDeviceOption[]>([]);
  const selectedDeviceId = shallowRef("");

  /** Resolves once the picker holds the current inputs; rejects so the recorder can report the failure. */
  async function refresh() {
    const devices = await listAudioInputDevices();
    inputDevices.value = devices;
    if (selectedDeviceId.value && !devices.some((device) => device.deviceId === selectedDeviceId.value)) {
      selectedDeviceId.value = "";
    }
  }

  return { inputDevices, selectedDeviceId, refresh };
}
