import clsx from "clsx";

import { KEYS, capitalizeString } from "@excalidraw/common";

import type { PointerType } from "@excalidraw/element/types";

import { trackEvent } from "../analytics";
import { t } from "../i18n";
import { getShortcutKey } from "../shortcut";

import { IconButton } from "./IconButton";
import {
  RectangleIcon,
  DiamondIcon,
  EllipseIcon,
  ArrowIcon,
  LineIcon,
  FreedrawIcon,
  TextIcon,
  ImageIcon,
  EraserIcon,
  LassoIcon,
  frameToolIcon,
  MagicIcon,
  mermaidLogoIcon,
  TableIcon,
} from "./icons";

import { isToolButtonDisabled } from "./toolButtons";

import type { CustomizableToolbarTool } from "../toolbarPreferences";
import type { AppClassProperties, ToolType, UIAppState } from "../types";

export type ToolConfig = {
  icon: React.ReactNode;
  /** letter shortcut(s) — the first one is shown in tooltips and badges */
  letterKey?: string | readonly string[];
  /** whether `letterKey` requires Shift to be held (e.g. Shift+X) */
  shiftKey?: boolean;
  numericKey?: string;
  /** whether the tool's shapes can be filled — fills the icon when active */
  fillable?: boolean;
  /**
   * re-activating the tool switches back to the previously active tool
   * (via the keyboard shortcut or ESC — see `setActiveTool`'s `toggle`
   * option)
   */
  toggle?: boolean;
};

/** preserves the exact keys while typing every entry as ToolConfig */
const defineTools = <T extends Record<string, ToolConfig>>(tools: T) =>
  tools as { [K in keyof T]: ToolConfig };

/**
 * Tool data — the single source of truth for tool buttons, keyboard
 * shortcuts (`findShapeByKey`), and the command palette. The toolbar layouts
 * decide which tools get their own buttons and which go in More tools.
 */
export const TOOLS = defineTools({
  rectangle: {
    icon: RectangleIcon,
    letterKey: KEYS.R,
    numericKey: KEYS["2"],
    fillable: true,
  },
  diamond: {
    icon: DiamondIcon,
    letterKey: KEYS.D,
    numericKey: KEYS["3"],
    fillable: true,
  },
  ellipse: {
    icon: EllipseIcon,
    letterKey: KEYS.O,
    numericKey: KEYS["4"],
    fillable: true,
  },
  arrow: {
    icon: ArrowIcon,
    letterKey: KEYS.A,
    numericKey: KEYS["5"],
    fillable: true,
  },
  line: {
    icon: LineIcon,
    letterKey: KEYS.L,
    numericKey: KEYS["6"],
    fillable: true,
  },
  freedraw: {
    icon: FreedrawIcon,
    letterKey: [KEYS.P, KEYS.X],
    numericKey: KEYS["7"],
  },
  text: {
    icon: TextIcon,
    letterKey: KEYS.T,
    numericKey: KEYS["8"],
  },
  image: {
    icon: ImageIcon,
    numericKey: KEYS["9"],
  },
  eraser: {
    icon: EraserIcon,
    letterKey: KEYS.E,
    numericKey: KEYS["0"],
    toggle: true,
  },
  frame: {
    icon: frameToolIcon,
    letterKey: KEYS.F,
  },
  lasso: {
    icon: LassoIcon,
    fillable: false,
  },
});

export type ToolbarToolType = keyof typeof TOOLS;

export const getToolbarToolLabel = (type: CustomizableToolbarTool) =>
  t(type === "mermaid" ? "toolBar.mermaidToExcalidraw" : `toolBar.${type}`);

export const getToolbarToolIcon = (type: CustomizableToolbarTool) =>
  type === "mermaid"
    ? mermaidLogoIcon
    : type === "magicframe"
    ? MagicIcon
    : type === "table"
    ? TableIcon
    : TOOLS[type].icon;

/**
 * tools that, when activated while already active, switch back to the
 * previously active tool (see `setActiveTool`'s `toggle` option)
 */
export const TOGGLE_TOOLS: readonly (ToolType | "custom")[] = (
  Object.keys(TOOLS) as ToolbarToolType[]
).filter((type) => TOOLS[type].toggle);

export const getToolLetter = (type: ToolbarToolType) => {
  const { letterKey, shiftKey } = TOOLS[type];
  if (!letterKey) {
    return letterKey;
  }
  const letter = capitalizeString(
    typeof letterKey === "string" ? letterKey : letterKey[0],
  );
  return shiftKey ? getShortcutKey(`Shift+${letter}`) : letter;
};

/** human-readable shortcut hint, e.g. "R or 2", used in tooltips & aria */
export const getToolShortcut = (type: ToolbarToolType) => {
  const letter = getToolLetter(type);
  const { numericKey } = TOOLS[type];
  return letter && numericKey != null
    ? `${letter} ${t("helpDialog.or")} ${numericKey}`
    : letter || numericKey;
};

export const findShapeByKey = (key: string, shiftKey: boolean = false) => {
  // CapsLock-insensitive: the caller excludes every modifier but shift, and
  // shift is matched explicitly below, so a capital letter on its own means
  // CapsLock
  const lowerKey = key.toLowerCase();

  for (const type of Object.keys(TOOLS) as ToolbarToolType[]) {
    const { letterKey, numericKey, shiftKey: requiresShift } = TOOLS[type];
    // shift-bound tools require shift; plain-bound ones require its absence
    if (shiftKey !== Boolean(requiresShift)) {
      continue;
    }
    if (
      (numericKey != null && key === numericKey) ||
      (letterKey &&
        (typeof letterKey === "string"
          ? letterKey === lowerKey
          : letterKey.includes(lowerKey)))
    ) {
      return type;
    }
  }
  return null;
};

export type ToolButtonComponentProps = {
  app: AppClassProperties;
  activeTool: UIAppState["activeTool"];
  /** hide the keybinding badge rendered in the button's corner */
  hideKeyBinding?: boolean;
  /**
   * hide all shortcut affordances (tooltip hint, aria-keyshortcuts, and the
   * keybinding badge) — used on mobile where there's no keyboard
   */
  hideShortcut?: boolean;
};

type ToolButtonBehavior = {
  /**
   * display the shortcut of another tool (tooltip, aria, keybinding badge) —
   * e.g. the lasso button shows the selection shortcut, which activates it
   * when lasso is the preferred selection tool
   */
  shortcutType?: ToolbarToolType;
  /**
   * custom activation — replaces the default track + `setActiveTool` (pen
   * detection still runs before it)
   */
  onSelect?: (
    app: AppClassProperties,
    data: { pointerType: PointerType | null },
  ) => void;
};

/**
 * Creates a toolbar button component for the given tool. Activation is
 * uniform: track + `setActiveTool` (recording the previous tool for toggle
 * tools), with pen detection on the first pen interaction.
 */
const createToolButton = (
  type: ToolbarToolType | "magicframe",
  behavior?: ToolButtonBehavior,
) => {
  const config: ToolConfig =
    type === "magicframe" ? { icon: MagicIcon } : TOOLS[type];
  const shortcutType =
    behavior?.shortcutType ?? (type === "magicframe" ? undefined : type);

  const ToolButtonComponent = ({
    app,
    activeTool,
    hideKeyBinding,
    hideShortcut,
  }: ToolButtonComponentProps) => {
    const label = capitalizeString(t(`toolBar.${type}`));
    const showShortcut =
      !hideShortcut && !app.props.UIOptions.essentialShortcutsOnly;
    const shortcut =
      showShortcut && shortcutType ? getToolShortcut(shortcutType) : undefined;

    return (
      <IconButton
        className={clsx({ fillable: config.fillable })}
        type="toggle"
        icon={config.icon}
        checked={activeTool.type === type}
        disabled={isToolButtonDisabled(app, type)}
        title={shortcut ? `${label} — ${shortcut}` : label}
        keyBindingLabel={
          hideKeyBinding || !showShortcut || !shortcutType
            ? undefined
            : getToolLetter(shortcutType) || TOOLS[shortcutType].numericKey
        }
        aria-label={label}
        aria-keyshortcuts={shortcut ?? undefined}
        data-testid={`toolbar-${type}`}
        onSelect={({ pointerType }) => {
          if (!app.state.penDetected && pointerType === "pen") {
            app.togglePenMode(true);
          }

          if (behavior?.onSelect) {
            behavior.onSelect(app, { pointerType });
            return;
          }

          if (app.state.activeTool.type !== type) {
            trackEvent("toolbar", type, "ui");
            app.setActiveTool({ type });
          }
        }}
      />
    );
  };

  ToolButtonComponent.displayName = `${capitalizeString(type)}IconButton`;

  return ToolButtonComponent;
};

export const RectangleToolButton = createToolButton("rectangle");
export const DiamondToolButton = createToolButton("diamond");
export const EllipseToolButton = createToolButton("ellipse");
export const ArrowToolButton = createToolButton("arrow");
export const LineToolButton = createToolButton("line");
export const FreedrawToolButton = createToolButton("freedraw");
export const TextToolButton = createToolButton("text");
export const ImageToolButton = createToolButton("image");
export const EraserToolButton = createToolButton("eraser");
export const FrameToolButton = createToolButton("frame");

export const LassoToolButton = createToolButton("lasso", {
  onSelect: (app) =>
    app.setActiveTool({
      type: app.state.activeTool.type === "lasso" ? "selection" : "lasso",
    }),
});

const TOOL_BUTTONS = {
  lasso: LassoToolButton,
  rectangle: RectangleToolButton,
  diamond: DiamondToolButton,
  ellipse: EllipseToolButton,
  arrow: ArrowToolButton,
  line: LineToolButton,
  freedraw: FreedrawToolButton,
  text: TextToolButton,
  eraser: EraserToolButton,
  image: ImageToolButton,
  frame: FrameToolButton,
  magicframe: createToolButton("magicframe", {
    onSelect: (app) => app.onMagicframeToolSelect(),
  }),
};

export const ToolbarToolButton = ({
  type,
  ...props
}: ToolButtonComponentProps & { type: CustomizableToolbarTool }) => {
  if (type === "table") {
    const label = getToolbarToolLabel(type);
    return (
      <IconButton
        type="button"
        icon={TableIcon}
        title={label}
        aria-label={label}
        data-testid="toolbar-table"
        disabled={
          !props.app.isInteractionEnabled() || props.app.state.viewModeEnabled
        }
        onClick={() => props.app.setOpenDialog({ name: "insertTable" })}
      />
    );
  }
  if (type === "mermaid") {
    const label = getToolbarToolLabel(type);
    return (
      <IconButton
        type="button"
        icon={mermaidLogoIcon}
        title={label}
        aria-label={label}
        data-testid="toolbar-mermaid"
        onClick={() => props.app.setOpenDialog({ name: "ttd", tab: "mermaid" })}
      />
    );
  }
  const ToolButton = TOOL_BUTTONS[type];
  return <ToolButton {...props} />;
};
