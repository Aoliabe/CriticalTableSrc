// TablePanels.tsx — everything around the tabletop.
import { ToolOn } from "./adventure/Tools";
import { AdventurePanel } from "./adventure/AdventurePanel";
import { TurnStrip } from "./adventure/TurnStrip";
import { ChatPanel } from "./chat/ChatPanel";
import { DicePanel } from "./chat/DicePanel";
import { SessionDrawer } from "./drawer/SessionDrawer";
import { MasterPanel } from "./master/MasterPanel";
import { HandoutWindows } from "./handouts/HandoutWindows";
import { MyVolume } from "./music/MyVolume";
import { AtExit } from "./master/AtExit";
import { Elsewhere, ShowMap } from "./master/ShowMap";
import { ScenePanel } from "./scene/ScenePanel";
import { MapAssets } from "./scene/MapAssets";
import { NotesPanel } from "./notes/NotesPanel";
import { Sheets } from "./sheets/Sheets";
import { DropChoice } from "./tokens/DropChoice";
import { TokenCard } from "./tokens/TokenCard";
import { QuickResources } from "./tokens/QuickResources";
import { Tour } from "./tour/Tour";

export function TablePanels() {
  return (
    <>
      <ChatPanel />
      <DicePanel />
      <TurnStrip />
      <SessionDrawer />
      <AdventurePanel />
      <NotesPanel />
      <MasterPanel />
      <ScenePanel />
      <MyVolume />
      <ToolOn />
      <Elsewhere />
      <AtExit />
      <ShowMap />
      <TokenCard />
      <QuickResources />
      <Sheets />
      <HandoutWindows />
      <DropChoice />
      <MapAssets />
      <Tour />
    </>
  );
}
