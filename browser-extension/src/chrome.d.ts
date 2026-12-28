interface ChromeTab {
  id?: number;
  windowId?: number;
  url?: string;
  title?: string;
  active?: boolean;
}

interface ChromeMessageSender {
  id?: string;
  tab?: ChromeTab;
  url?: string;
}

interface ChromeAlarm {
  name: string;
  scheduledTime?: number;
  periodInMinutes?: number;
}

interface ChromeDebuggee {
  tabId?: number;
  extensionId?: string;
  targetId?: string;
}

interface ChromeManifest {
  version: string;
  name?: string;
}

declare const chrome: {
  readonly runtime: {
    readonly id: string;
    readonly lastError: { message?: string } | undefined;
    getManifest(): ChromeManifest;
    sendMessage<TMessage = unknown, TReply = unknown>(
      message: TMessage,
      callback?: (response: TReply | undefined) => void,
    ): void;
    readonly onMessage: {
      addListener(
        listener: (
          message: unknown,
          sender: ChromeMessageSender,
          sendResponse: (response: unknown) => void,
        ) => boolean | undefined | void,
      ): void;
    };
    readonly onStartup: {
      addListener(listener: () => void): void;
    };
    readonly onInstalled: {
      addListener(listener: () => void): void;
    };
  };
  readonly storage: {
    readonly local: {
      get(keys: string | readonly string[]): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
      remove(keys: string | readonly string[]): Promise<void>;
    };
  };
  readonly alarms: {
    get(name: string): Promise<ChromeAlarm | undefined>;
    create(
      name: string,
      alarmInfo: { periodInMinutes?: number; delayInMinutes?: number },
    ): Promise<void> | void;
    readonly onAlarm: {
      addListener(listener: (alarm: ChromeAlarm) => void): void;
    };
  };
  readonly tabs: {
    create(createProperties: { url?: string; active?: boolean }): Promise<ChromeTab>;
    get(tabId: number): Promise<ChromeTab>;
    update(tabId: number, updateProperties: { url?: string; active?: boolean }): Promise<ChromeTab>;
    query(queryInfo: { active?: boolean; windowId?: number }): Promise<ChromeTab[]>;
    remove(tabIds: number | readonly number[]): Promise<void>;
  };
  readonly windows: {
    update(windowId: number, updateInfo: { focused?: boolean }): Promise<unknown>;
  };
  readonly debugger: {
    attach(target: ChromeDebuggee, requiredVersion: string, callback?: () => void): void;
    detach(target: ChromeDebuggee, callback?: () => void): void;
    sendCommand(
      target: ChromeDebuggee,
      method: string,
      commandParams?: Record<string, unknown>,
      callback?: (result?: unknown) => void,
    ): void;
    readonly onEvent: {
      addListener(listener: (source: ChromeDebuggee, method: string, params?: unknown) => void): void;
    };
    readonly onDetach: {
      addListener(listener: (source: ChromeDebuggee, reason: string) => void): void;
    };
  };
  readonly scripting: {
    executeScript<TArgs extends readonly unknown[] = readonly unknown[]>(injection: {
      target: { tabId: number; allFrames?: boolean };
      func: (...args: TArgs) => unknown;
      args?: TArgs;
    }): Promise<unknown[]>;
  };
};
