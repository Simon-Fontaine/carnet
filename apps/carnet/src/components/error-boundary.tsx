/**
 * Root safety nets: a React ErrorBoundary for unexpected render crashes, and a
 * dedicated Recovery screen when IndexedDB holds data that failed schema
 * validation (so nothing is ever silently overwritten).
 */
import { Component, type ErrorInfo, type ReactNode } from "react";
import { t } from "~/i18n";
import { today } from "~/lib/dates";
import { downloadBlob } from "~/lib/files";
import { navigate } from "~/router";
import { Icon } from "./icons";
import { RestoreButton } from "./restore";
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
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 px-6 py-12">
        <span className="flex size-10 items-center justify-center rounded-lg bg-red-soft text-red">
          <Icon name="warning" size="lg" />
        </span>
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          {t("app.errorBoundaryTitle")}
        </h1>
        <p className="text-ink-2">{t("app.errorBoundaryBody")}</p>
        <div className="mt-1 flex flex-wrap gap-2">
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
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 px-6 py-12">
      <span className="flex size-10 items-center justify-center rounded-lg bg-amber-soft text-amber">
        <Icon name="warning" size="lg" />
      </span>
      <h1 className="font-display text-2xl font-semibold tracking-tight">
        {t("store.recoveryTitle")}
      </h1>
      <p className="text-ink-2">{t("store.recoveryBody")}</p>
      {issues.length > 0 && (
        <ul className="list-disc space-y-1 rounded-lg border border-line bg-surface py-3 pr-4 pl-8 text-sm text-ink-2">
          {issues.slice(0, 5).map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      )}
      <div className="mt-1 flex flex-wrap gap-2">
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
