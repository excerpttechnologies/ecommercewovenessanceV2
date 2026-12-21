"use client";
import { create } from "zustand";

export interface ConfirmOptions {
  /** Short heading, e.g. "Mark as shipped?". */
  title: string;
  /** One or two plain sentences under the heading. */
  message?: string;
  /** Text of the main button. Defaults to "Yes, continue". */
  confirmLabel?: string;
  /** Text of the other button. Defaults to "Cancel". */
  cancelLabel?: string;
  /** Red main button, for deletes and things that can't be undone. */
  danger?: boolean;
}

interface ConfirmRequest extends ConfirmOptions {
  id: number;
  resolve: (ok: boolean) => void;
}

interface ConfirmState {
  request: ConfirmRequest | null;
  ask: (options: ConfirmOptions) => Promise<boolean>;
  answer: (ok: boolean) => void;
}

let nextId = 1;

/** One website-styled confirm popup at a time, in place of the browser's `confirm()`. */
export const useConfirm = create<ConfirmState>((set, get) => ({
  request: null,
  ask: (options) =>
    new Promise<boolean>((resolve) => {
      get().request?.resolve(false);
      set({ request: { ...options, id: nextId++, resolve } });
    }),
  answer: (ok) => {
    const request = get().request;
    if (!request) return;
    set({ request: null });
    request.resolve(ok);
  },
}));

/** `if (!(await askConfirm({ title: "Delete this?" }))) return;` — needs <ConfirmDialog /> mounted (the admin shell does). */
export function askConfirm(options: ConfirmOptions | string): Promise<boolean> {
  return useConfirm.getState().ask(typeof options === "string" ? { title: options } : options);
}
