/**
 * Accessible click/keyboard/touch info popover built on the native Popover API.
 * Moves secondary explanations, caveats, and tips out of dense UI chrome.
 */
import { cn } from "@carnet/core/cn";
import type { ReactNode } from "react";
import type { IconName } from "./icons";
import styles from "./info-popover.module.css";
import { Popover } from "./overlays";
import { IconButton } from "./ui";

export function InfoPopover({
  label,
  title,
  icon = "info",
  align = "end",
  side = "bottom",
  className,
  children,
}: {
  label: string;
  title?: ReactNode;
  icon?: IconName;
  align?: "start" | "end";
  side?: "bottom" | "top";
  className?: string;
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  return (
    <Popover
      align={align}
      side={side}
      className={cn(styles.panel, className)}
      button={(props) => (
        <IconButton
          icon={icon}
          size="sm"
          label={label}
          className={styles.trigger}
          {...props}
        />
      )}
    >
      {(close) => (
        <>
          {title && <p className={styles.title}>{title}</p>}
          <div className={styles.body}>
            {typeof children === "function" ? children(close) : children}
          </div>
        </>
      )}
    </Popover>
  );
}
