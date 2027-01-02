interface ChromeTab {
  id?: number;
  windowId?: number;
  url?: string;
  title?: string;
  favIconUrl?: string;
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
  version_name?: string;
  name?: string;
}

declare const chrome: {
  readonly runtime: {
    readonly id: string;
    readonly lastError: { message?: string } | undefined;
    getManifest(): ChromeManifest;
    reload(): void;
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
      removeListener(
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
      addListener(listener: (details?: { readonly reason?: string }) => void): void;
    };
  };
  readonly storage: {
    readonly local: {
      get(keys: string | readonly string[]): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
      remove(keys: string | readonly string[]): Promise<void>;
    };
    readonly onChanged: {
      addListener(listener: (changes: Record<string, unknown>, areaName: string) => void): void;
      removeListener(listener: (changes: Record<string, unknown>, areaName: string) => void): void;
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
    query(queryInfo: { active?: boolean; currentWindow?: boolean; windowId?: number }): Promise<ChromeTab[]>;
    remove(tabIds: number | readonly number[]): Promise<void>;
    readonly onUpdated: {
      addListener(
        listener: (tabId: number, changeInfo: { status?: string; url?: string }, tab: ChromeTab) => void,
      ): void;
    };
    readonly onRemoved: {
      addListener(listener: (tabId: number) => void): void;
    };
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
    executeScript<TArgs extends readonly unknown[] = readonly unknown[]>(
      injection:
        | {
            target: { tabId: number; allFrames?: boolean };
            func: (...args: TArgs) => unknown;
            args?: TArgs;
          }
        | {
            target: { tabId: number; allFrames?: boolean };
            files: string[];
          },
    ): Promise<unknown[]>;
  };
  readonly contextMenus: {
    removeAll(callback?: () => void): void;
    create(createProperties: {
      id: string;
      title: string;
      contexts: readonly string[];
      documentUrlPatterns?: readonly string[];
    }): void;
    readonly onClicked: {
      addListener(
        listener: (
          info: {
            menuItemId: string | number;
            selectionText?: string;
            srcUrl?: string;
            pageUrl?: string;
          },
          tab?: ChromeTab,
        ) => void,
      ): void;
    };
  };
  readonly action: {
    setBadgeText(details: { text: string; tabId?: number }): Promise<void> | void;
    setBadgeBackgroundColor(details: { color: string; tabId?: number }): Promise<void> | void;
  };
};
