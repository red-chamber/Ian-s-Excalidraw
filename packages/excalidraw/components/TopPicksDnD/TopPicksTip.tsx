import clsx from "clsx";

/** Hint shown when the picker supports dragging an item into its top picks. */
export const TopPicksTip = ({
  className,
  tip,
}: {
  className?: string;
  tip: React.ReactNode;
}) => <div className={clsx("top-picks-dnd__tip", className)}>{tip}</div>;
