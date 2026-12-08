/**
 * Root safety nets: a React ErrorBoundary for unexpected render crashes, and a
 * dedicated Recovery screen when IndexedDB holds data that failed schema
 * validation (so nothing is ever silently overwritten).
 */
import { cn } from "@carnet/core/cn";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { t } from "~/i18n";
import { today } from "~/lib/dates";
import { downloadBlob } from "~/lib/files";
import { navigate } from "~/router";
import { Icon } from "./icons";
import { RestoreButton } from "./restore";
import styles from "./status-page.module.css";
import { Button } from "./ui";

interface Props {
  children: ReactNode;
}
interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[carnet] render error", error, info.componentStack);
  }

  private reset = () => {
    this.setState({ error: null });
    navigate("/", { replace: true });
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className={styles.recovery}>
        <span className={cn(styles.badge, styles.badgeError)}>
          <Icon name="warning" size="lg" />
        </span>
        <h1 className={styles.heading}>{t("app.errorBoundaryTitle")}</h1>
        <p className={styles.body}>{t("app.errorBoundaryBody")}</p>
        <div className={styles.actions}>
          <Button variant="primary" onClick={() => location.reload()}>
            {t("app.reload")}
          </Button>
          <Button variant="secondary" onClick={this.reset}>
            {t("app.backHome")}
          </Button>
        </div>
      </main>
    );
  }
}

export function LoadRecovery({
  issues,
  raw,
}: {
  issues: string[];
  raw: unknown;
}) {
  const downloadRaw = () => {
    let text: string;
    try {
      text = JSON.stringify(raw, null, 2);
    } catch {
      text = String(raw);
    }
    downloadBlob(
      new Blob([text], { type: "application/json" }),
      `carnet-raw-${today()}.json`,
    );
  };

  return (
    <main className={styles.recovery}>
      <span className={cn(styles.badge, styles.badgeWarn)}>
        <Icon name="warning" size="lg" />
      </span>
      <h1 className={styles.heading}>{t("store.recoveryTitle")}</h1>
      <p className={styles.body}>{t("store.recoveryBody")}</p>
      {issues.length > 0 && (
        <ul className={styles.issues}>
          {issues.slice(0, 5).map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      )}
      <div className={styles.actions}>
        <Button variant="primary" icon="download" onClick={downloadRaw}>
          {t("store.downloadRaw")}
        </Button>
        <RestoreButton dataOnly variant="secondary" />
        <Button variant="ghost" onClick={() => location.reload()}>
          {t("app.reload")}
        </Button>
      </div>
    </main>
  );
}
