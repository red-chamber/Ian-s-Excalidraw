import { getShortcutKey } from "../../shortcut";
import { useAppProps } from "../App.context";

export const TTDDialogSubmitShortcut = () => {
  if (useAppProps().UIOptions.essentialShortcutsOnly) {
    return null;
  }
  return (
    <div className="ttd-dialog-submit-shortcut">
      <div className="ttd-dialog-submit-shortcut__key">
        {getShortcutKey("CtrlOrCmd")}
      </div>
      <div className="ttd-dialog-submit-shortcut__key">
        {getShortcutKey("Enter")}
      </div>
    </div>
  );
};
