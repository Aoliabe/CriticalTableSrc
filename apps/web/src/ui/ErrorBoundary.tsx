// ErrorBoundary.tsx — when a part of the page breaks, people read that instead of seeing it go blank.
import { Component, type ReactNode } from "react";
import { t } from "../i18n/i18n";

export class ErrorBoundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }

  override render() {
    if (!this.state.broken) return this.props.children;
    return <p role="alert">{t("common.somethingBrokePage")} <a href={location.href}>{t("common.reload")}</a></p>;
  }
}
