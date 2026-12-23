import { t } from "@excalidraw/excalidraw/i18n";

import "./DesktopWindowControls.scss";

type DesktopWindow = {
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  close(): Promise<void>;
  destroy?(): Promise<void>;
  onCloseRequested?(
    handler: (event: { preventDefault(): void }) => Promise<void>,
  ): Promise<() => void | Promise<void>>;
};

type DesktopWindowHost = Window & {
  __TAURI__?: {
    window?: { getCurrentWindow(): DesktopWindow };
  };
};

export const getDesktopWindow = (view: Window | null | undefined) =>
  (
    view as DesktopWindowHost | null | undefined
  )?.__TAURI__?.window?.getCurrentWindow() ?? null;

export const DesktopWindowControls = ({
  desktopWindow,
  onClose,
}: {
  desktopWindow: DesktopWindow;
  onClose: () => Promise<void>;
}) => {
  const buttons = [
    {
      label: t("labels.minimizeDesktopWindow"),
      path: "M3 11h10",
      run: () => desktopWindow.minimize(),
    },
    {
      label: t("labels.toggleMaximizedDesktopWindow"),
      path: "M3 3.5h10v9H3z",
      run: () => desktopWindow.toggleMaximize(),
    },
    {
      label: t("labels.closeDesktopWindow"),
      path: "m4 4 8 8m0-8-8 8",
      run: onClose,
      close: true,
    },
  ];

  return (
    <div
      className="desktop-window-controls"
      role="group"
      aria-label={t("labels.desktopWindowControls")}
    >
      <span
        className="desktop-window-controls__grip"
        data-tauri-drag-region=""
        title={t("labels.moveDesktopWindow")}
        aria-hidden="true"
      />
      {buttons.map(({ label, path, run, close }) => (
        <button
          key={label}
          type="button"
          title={label}
          aria-label={label}
          data-close={close}
          onClick={() => void run().catch(console.error)}
        >
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d={path} stroke="currentColor" strokeWidth="1.25" />
          </svg>
        </button>
      ))}
    </div>
  );
};
