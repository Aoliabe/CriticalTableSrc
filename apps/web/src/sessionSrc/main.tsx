// main.tsx — the table's page: the door first; for those who belong, the tabletop (framework-free) and the panels (React)
// around it, both on the same store.
import { createRoot } from "react-dom/client";
import { TermsDialog } from "../profileSrc/news/TermsDialog";
import { api } from "../shared/api";
import { mount } from "../ui/mount";
import { setupTabletop } from "./engine/tabletop";
import { setupTransfers } from "./files/transfer";
import { hearBeyond20, listenOutside } from "./store/outside";
import { ClosedDoor, Door } from "./panels/door/Door";
import { dropInviteToken, standing, type Standing } from "./panels/door/access";
import { TablePanels } from "./panels/TablePanels";
import { setupSheetSwipe } from "./panels/sheetSwipe";
import { syncTable } from "./store/sync";
import { table } from "./store/tableStore";
import { t } from "../i18n/i18n";

/** The browser's tab says which table it is. */
const nameTab = (name: string) => { document.title = name || "CriticalTable"; };

function sitDown(sessionId: string, me: Standing) {
  dropInviteToken();
  table.setState({ sessionId, role: me.role!, myKey: me.key ?? "", loggedIn: me.loggedIn, name: me.sessionName });
  nameTab(me.sessionName);
  table.subscribe((s, before) => { if (s.name !== before.name) nameTab(s.name); });
  setupTransfers();
  setupSheetSwipe();
  setupTabletop();
  listenOutside();
  syncTable();                     // last: what it brings finds everything ready
  mount(<TablePanels />);
}

/** Someone logged in who hasn't agreed to the terms in force (new ones came out) does, before sitting at any table. */
async function agreed(me: Standing) {
  if (!me.loggedIn || (await api.get<{ termsAccepted: boolean }>("/api/me")).termsAccepted) return;
  const box = document.body.appendChild(document.createElement("div")), root = createRoot(box);
  await new Promise<void>(done => root.render(<TermsDialog required onClose={() => {}} onAccepted={done} />));
  root.unmount(); box.remove();
}

hearBeyond20();                    // it says hello once, maybe before the door opens
const sessionId = new URLSearchParams(location.search).get("id");
if (!sessionId) location.replace("profile.html");
else standing(sessionId).then(async me => { await agreed(me); return me; }).then(
  me => { if (me.status === "member") sitDown(sessionId, me); else { nameTab(me.sessionName); mount(<Door sessionId={sessionId} first={me} />); } },
  (err: Error) => mount(<ClosedDoor title={t("table.canTOpenSession")}><p>{err.message}</p></ClosedDoor>));
