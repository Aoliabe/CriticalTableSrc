// DropChoice.tsx — what a file dropped on the table is, asked where it was dropped: only of those who run the table (what players
// drop can only be one thing).
import { canChangeMap } from "@criticaltable/shared";
import { toast } from "../../../shared/notice";
import { addMap, replaceMap, shareMap, shareMaps } from "../../engine/map";
import { newHandout } from "../../files/newHandout";
import { openMasterTab, startToken, table } from "../../store/tableStore";
import { useLight, useTable } from "../../store/useTable";
import { t } from "../../../i18n/i18n";

export function DropChoice() {
  const dropped = useTable(s => s.dropped), may = useTable(s => canChangeMap(s.role)), loggedIn = useTable(s => s.loggedIn), light = useLight();
  if (!dropped || !may) return null;
  const { file, at, lib, more } = dropped, pdf = file.type === "application/pdf" || /\.json$/i.test(file.name);
  const done = () => table.setState({ dropped: null });
  const choice = (label: string, work: () => Promise<unknown> | void, failed: string, first = false) => (
    <button key={label} type="button" className={first ? "gold-button" : "grey-button"} autoFocus={first} onClick={() => {
      done();
      Promise.resolve(work()).catch(err => toast((err as Error).message || failed, "err"));
    }}>{label}</button>
  );
  if (more?.length && !light) {                              // a light table has one map: only the first file counts
    const all = [file, ...more], put = (layer?: "above") => async () => {
      const left = await shareMaps(all, layer);
      if (left) toast(t("scene.tooMany", { n: left }), "info");
    };
    return (
      <div className="drop-choice" role="dialog" style={{ left: Math.max(8, Math.min(at.clientX, innerWidth - 530)), top: Math.min(at.clientY, innerHeight - 60) }}>
        <span>{t("token.useManyAs", { n: all.length })}</span>
        {choice(t("common.maps"), put(), t("common.couldNotShareMap"), true)}
        {choice(t("scene.objects"), put("above"), t("common.couldNotShareMap"))}
        <button type="button" className="drawer-close" title={t("common.cancel")} aria-label={t("common.cancel")} onClick={done}>×</button>
      </div>
    );
  }
  const handout = choice(t("notes.handout"), async () => { await newHandout(file, lib); openMasterTab("handouts"); }, t("common.couldNotAddHandout"), pdf && (!loggedIn || light));
  return (
    <div className="drop-choice" role="dialog" style={{ left: Math.max(8, Math.min(at.clientX, innerWidth - 530)), top: Math.min(at.clientY, innerHeight - 60) }}>
      <span>{t("token.useAsStart")}<b>{file.name.length > 28 ? `${file.name.slice(0, 25)}…` : file.name}</b>{t("token.useAsEnd")}</span>
      {light ? (
        <>
          {!pdf && choice(t("common.map"), () => replaceMap(file, lib), t("common.couldNotShareMap"), true)}
          {!pdf && choice(t("common.token"), () => startToken({ file, at, lib }), "")}
          {handout}
        </>
      ) : pdf ? <>{loggedIn && choice(t("token.characterSheet"), () => startToken({ sheet: file, at }), "", true)}{handout}</> : (
        <>
          {choice(t("common.map"), () => shareMap(file, lib), t("common.couldNotShareMap"), true)}
          {choice(t("common.newMap"), () => addMap(file, lib), t("common.couldNotAddMap"))}
          {choice(t("scene.object"), () => shareMap(file, lib, "above"), t("common.couldNotShareMap"))}
          {choice(t("common.token"), () => startToken({ file, at, lib }), "")}
          {handout}
        </>
      )}
      <button type="button" className="drawer-close" title={t("common.cancel")} aria-label={t("common.cancel")} onClick={done}>×</button>
    </div>
  );
}
