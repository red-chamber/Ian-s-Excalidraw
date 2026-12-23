import clsx from "clsx";
import React, { useEffect, useRef, useState } from "react";

import { KEYS, queryFocusableElements } from "@excalidraw/common";

import { useSetAtom } from "../editor-jotai";
import { useCallbackRefState } from "../hooks/useCallbackRefState";
import { t } from "../i18n";

import {
  useExcalidrawContainer,
  useEditorInterface,
  useExcalidrawSetAppState,
} from "./App.context";
import { Island } from "./Island";
import { isLibraryMenuOpenAtom } from "./libraryMenuAtoms";
import { Modal } from "./Modal";
import { CloseIcon } from "./icons";

import "./Dialog.scss";

export type DialogSize = number | "small" | "regular" | "wide" | undefined;

export interface DialogProps {
  children: React.ReactNode;
  className?: string;
  size?: DialogSize;
  onCloseRequest(): void;
  title: React.ReactNode | false;
  autofocus?: boolean;
  closeOnClickOutside?: boolean;
  draggable?: boolean;
  suppressContextMenu?: boolean;
}

function getDialogSize(size: DialogSize): number {
  if (size && typeof size === "number") {
    return size;
  }

  switch (size) {
    case "small":
      return 550;
    case "wide":
      return 1024;
    case "regular":
    default:
      return 800;
  }
}

export const Dialog = (props: DialogProps) => {
  const [islandNode, setIslandNode] = useCallbackRefState<HTMLDivElement>();
  const [lastActiveElement] = useState(document.activeElement);
  const { id } = useExcalidrawContainer();
  const isFullscreen = useEditorInterface().formFactor === "phone";
  const draggable = props.draggable && !isFullscreen;
  const position = useRef({ x: 0, y: 0 });
  const drag = useRef<{
    pointerId: number;
    panel: HTMLElement;
    bounds: DOMRect;
    x: number;
    y: number;
    clientX: number;
    clientY: number;
  } | null>(null);

  const onTitlePointerDown = (
    event: React.PointerEvent<HTMLHeadingElement>,
  ) => {
    if (event.button !== 0) {
      return;
    }
    const panel = event.currentTarget.closest<HTMLElement>(".Modal__content");
    if (!panel) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      panel,
      bounds: panel.getBoundingClientRect(),
      ...position.current,
      clientX: event.clientX,
      clientY: event.clientY,
    };
  };

  const onTitlePointerMove = (
    event: React.PointerEvent<HTMLHeadingElement>,
  ) => {
    const current = drag.current;
    const view = event.currentTarget.ownerDocument.defaultView;
    if (!current || !view || current.pointerId !== event.pointerId) {
      return;
    }
    const { bounds } = current;
    const inset = 8;
    const x =
      current.x +
      Math.max(
        inset - bounds.left,
        Math.min(
          event.clientX - current.clientX,
          view.innerWidth - inset - bounds.right,
        ),
      );
    const y =
      current.y +
      Math.max(
        inset - bounds.top,
        Math.min(
          event.clientY - current.clientY,
          view.innerHeight - inset - bounds.bottom,
        ),
      );
    position.current = { x, y };
    current.panel.style.translate = `${x}px ${y}px`;
  };

  const onTitlePointerEnd = (event: React.PointerEvent<HTMLHeadingElement>) => {
    if (drag.current?.pointerId === event.pointerId) {
      drag.current = null;
    }
  };

  useEffect(() => {
    if (!islandNode) {
      return;
    }

    const focusableElements = queryFocusableElements(islandNode);

    setTimeout(() => {
      if (focusableElements.length > 0 && props.autofocus !== false) {
        // If there's an element other than close, focus it.
        (focusableElements[1] || focusableElements[0]).focus();
      }
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === KEYS.TAB) {
        const focusableElements = queryFocusableElements(islandNode);
        const { activeElement } = document;
        const currentIndex = focusableElements.findIndex(
          (element) => element === activeElement,
        );

        if (currentIndex === 0 && event.shiftKey) {
          focusableElements[focusableElements.length - 1].focus();
          event.preventDefault();
        } else if (
          currentIndex === focusableElements.length - 1 &&
          !event.shiftKey
        ) {
          focusableElements[0].focus();
          event.preventDefault();
        }
      }
    };

    islandNode.addEventListener("keydown", handleKeyDown);

    return () => islandNode.removeEventListener("keydown", handleKeyDown);
  }, [islandNode, props.autofocus]);

  const setAppState = useExcalidrawSetAppState();
  const setIsLibraryMenuOpen = useSetAtom(isLibraryMenuOpenAtom);

  const onClose = () => {
    setAppState({ openMenu: null });
    setIsLibraryMenuOpen(false);
    (lastActiveElement as HTMLElement).focus();
    props.onCloseRequest();
  };

  return (
    <Modal
      className={clsx("Dialog", props.className, {
        "Dialog--fullscreen": isFullscreen,
        "Dialog--draggable": draggable,
      })}
      labelledBy={`${id}-dialog-title`}
      maxWidth={getDialogSize(props.size)}
      onCloseRequest={onClose}
      closeOnClickOutside={props.closeOnClickOutside}
      suppressContextMenu={props.suppressContextMenu}
    >
      <Island ref={setIslandNode}>
        {props.title && (
          <h2
            id={`${id}-dialog-title`}
            className="Dialog__title"
            onPointerDown={draggable ? onTitlePointerDown : undefined}
            onPointerMove={draggable ? onTitlePointerMove : undefined}
            onPointerUp={draggable ? onTitlePointerEnd : undefined}
            onPointerCancel={draggable ? onTitlePointerEnd : undefined}
            onLostPointerCapture={draggable ? onTitlePointerEnd : undefined}
          >
            <span className="Dialog__titleContent">{props.title}</span>
          </h2>
        )}
        {isFullscreen && (
          <button
            className="Dialog__close"
            onClick={onClose}
            title={t("buttons.close")}
            aria-label={t("buttons.close")}
            type="button"
          >
            {CloseIcon}
          </button>
        )}
        <div className="Dialog__content">{props.children}</div>
      </Island>
    </Modal>
  );
};
