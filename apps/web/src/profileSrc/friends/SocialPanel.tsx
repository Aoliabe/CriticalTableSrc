// SocialPanel.tsx — the Social tab: add a friend, answer requests, your friends, and who you blocked, each list in pages.
import { useRef, useState } from "react";
import { ActionButton } from "../../ui/ActionButton";
import { useT } from "../../i18n/i18n";
import { ItemList } from "../../ui/ItemList";
import { CardModal, CardName } from "../../ui/card/PlayerCard";
import { useHash } from "../../ui/useHash";
import { SessionFinder } from "../finder/SessionFinder";
import type { Friends } from "./useFriends";

/** "#social/finder" shows the Session Finder instead. */
export function SocialPanel({ friends }: { friends: Friends }) {
  return useHash().split("/")[1] === "finder" ? <SessionFinder /> : <Social friends={friends} />;
}

function Social({ friends }: { friends: Friends }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const blockInput = useRef<HTMLInputElement>(null);
  const { incoming, outgoing, blocked } = friends;
  const [card, setCard] = useState<number | null>(null);
  const block = (user_id: number) => (
    <ActionButton className="red-button" confirm={{ question: t("friends.blockAsk"), yes: t("friends.block") }}
                  act={async () => { await friends.block({ user_id }); }}>{t("friends.block")}</ActionButton>
  );
  return (
    <div id="friendship" className="profile-wrapper">
      <a id="sessionFinderBtn" className="gold-button finder-open" href="#social/finder">{t("finder.title")}</a>
      <div id="friendControls" className="profile-sessions">
        <input ref={input} type="text" id="friendIdInput" className="session-input" placeholder={t("friends.placeholder")} />
        <ActionButton id="addFriendBtn" className="gold-button" act={async () => {
          const name = input.current!.value.trim();
          if (!name) return { kind: "info", text: t("friends.typeName") };
          const { message } = await friends.request(name);
          input.current!.value = "";
          return { kind: "ok", text: t("friends.answer", { message, name }) };
        }}>{t("friends.add")}</ActionButton>
      </div>

      {/* requests only show while there are some */}
      <div className="friends-incoming">
        <ItemList id="incomingRequests" title={t("requests.incoming")} list={incoming} pagerId="incomingRequestPagination" keyOf={f => f.user_id}>
          {f => (
            <>
              <CardName id={f.user_id} name={f.display_name} open={setCard} />
              <ActionButton className="gold-button" act={async () => { await friends.answer(f.user_id, true); }}>{t("common.accept")}</ActionButton>
              <ActionButton className="red-button" act={async () => { await friends.answer(f.user_id, false); }}>{t("requests.deny")}</ActionButton>
              {block(f.user_id)}
            </>
          )}
        </ItemList>
      </div>
      <div className="friends-outgoing">
        <ItemList id="outgoingRequests" title={t("requests.sent")} list={outgoing} pagerId="outgoingRequestPagination" keyOf={f => f.user_id}>
          {f => (
            <>
              <CardName id={f.user_id} name={f.display_name} open={setCard} />
              <ActionButton className="red-button" act={async () => { await friends.cancel(f.user_id); }}>{t("common.cancel")}</ActionButton>
            </>
          )}
        </ItemList>
      </div>

      <div className="profile-friends">
        <h2>{t("friends.mine")}</h2>
        <input id="friendSearch" type="search" className="session-input-text asset-search" placeholder={t("friends.search")}
               aria-label={t("friends.search")} maxLength={50} value={friends.name} onChange={e => friends.setName(e.target.value)} />
        <ItemList id="friendsList" list={friends.friends} pagerId="friendPagination"
                  empty={friends.searched ? t("friends.noMatch") : t("friends.none")} keyOf={f => f.user_id}>
          {f => (
            <>
              <CardName id={f.user_id} name={f.display_name} open={setCard} />
              <ActionButton className="red-button" confirm={{ question: t("friends.removeAsk"), yes: t("common.remove") }}
                            act={async () => { await friends.end(f.user_id); }}>{t("friends.unfriend")}</ActionButton>
              {block(f.user_id)}
            </>
          )}
        </ItemList>
      </div>

      <div className="profile-blocked">
        <h2>{t("friends.blocked")}</h2>
        <div id="blockControls" className="profile-sessions">
          <input ref={blockInput} type="text" id="blockNameInput" className="session-input" placeholder={t("friends.blockPlaceholder")} maxLength={50} />
          <ActionButton id="blockBtn" className="red-button" confirm={{ question: t("friends.blockAsk"), yes: t("friends.block") }} act={async () => {
            const name = blockInput.current!.value.trim();
            if (!name) return { kind: "info", text: t("friends.typeBlockName") };
            await friends.block({ name });
            blockInput.current!.value = "";
          }}>{t("friends.block")}</ActionButton>
        </div>
        <ItemList id="blockedList" list={blocked} pagerId="blockedPagination" keyOf={f => f.user_id}>
          {f => (
            <>
              <CardName id={f.user_id} name={f.display_name} open={setCard} />
              <ActionButton className="gold-button" act={async () => { await friends.unblock(f.user_id); }}>{t("friends.unblock")}</ActionButton>
            </>
          )}
        </ItemList>
      </div>
      {card !== null && <CardModal userId={card} onClose={() => setCard(null)} />}
    </div>
  );
}
