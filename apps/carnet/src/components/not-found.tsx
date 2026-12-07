import { t } from "~/i18n";
import { Link } from "~/router";
import styles from "./status-page.module.css";

export function NotFound({ message }: { message?: string }) {
  return (
    <div className={styles.notFound}>
      <h1 className={styles.heading}>{t("notFound.pageNotFound")}</h1>
      <p className={styles.body}>
        {message ?? t("notFound.thisAddressLeadsNowhereOr")}
      </p>
      <Link href="/" className={styles.link}>
        {t("notFound.backToTheStart")}
      </Link>
    </div>
  );
}
