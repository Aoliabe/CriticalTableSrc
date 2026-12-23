// transfers.sockets.ts — files go from one browser at the table straight to another (WebRTC). The server only knows who
// has which file, and passes their signals on, always inside the same table.
import { ASSET_ID } from "@criticaltable/shared";
import type { AppServer, AppSocket } from "../../core/socket";
import { iceFor } from "./ice";

export function transferSockets({ io }: { io: AppServer }) {
  // room -> assetId -> ids of the sockets that have the file
  const holders = new Map<string, Map<string, Set<string>>>();

  return (socket: AppSocket) => {
    socket.on("asset:ice", (_, answer) => {
      if (typeof answer !== "function") return;
      if (!socket.data.room) return answer({ iceServers: [] });
      void iceFor(socket.id).then(iceServers => answer({ iceServers }));
    });

    socket.on("asset:have", ({ assetId }) => {
      const room = socket.data.room;
      if (!room || !ASSET_ID.test(assetId)) return;
      let byAsset = holders.get(room);
      if (!byAsset) holders.set(room, (byAsset = new Map()));
      let ids = byAsset.get(assetId);
      if (!ids) byAsset.set(assetId, (ids = new Set()));
      ids.add(socket.id);
    });

    socket.on("asset:want", ({ assetId }) => {
      const room = socket.data.room;
      if (!room || !ASSET_ID.test(assetId)) return;
      // only those still at the table
      const candidates = [...(holders.get(room)?.get(assetId) ?? [])].filter(
        id => id !== socket.id && io.sockets.sockets.get(id)?.data.room === room);
      if (!candidates.length) return void socket.emit("asset:unavailable", { assetId });
      const holder = candidates[Math.floor(Math.random() * candidates.length)]!;
      io.to(holder).emit("asset:send", { assetId, to: socket.id });
    });

    socket.on("asset:signal", ({ target: id, transferId, kind, data }) => {
      const room = socket.data.room;
      const target = io.sockets.sockets.get(id);
      if (!room || !target || target.data.room !== room) return;
      target.emit("asset:signal", { from: socket.id, transferId, kind, data });
    });

    socket.on("disconnect", () => {
      for (const [room, byAsset] of holders) {
        for (const [assetId, ids] of byAsset) {
          ids.delete(socket.id);
          if (!ids.size) byAsset.delete(assetId);
        }
        if (!byAsset.size) holders.delete(room);
      }
    });
  };
}
