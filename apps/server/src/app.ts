// app.ts — the one place where everything is put together: each feature's storage, rules and events, and what they need
// from each other. It does not listen or touch the database on its own, so tests can start it on any port (see server.ts).
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import { createServer } from "http";
import path from "path";
import { Server } from "socket.io";
import { identityOf, unseen } from "@criticaltable/shared";
import { endLogins } from "./core/auth";
import { createDb, pool } from "./core/db";
import { createLive } from "./core/live";
import { gate, identifySocket, protect, type AppServer } from "./core/socket";
import { createAccountRepository } from "./features/accounts/accounts.repository";
import { accountRoutes } from "./features/accounts/accounts.routes";
import { createDiceSkins, diceSkinRoutes } from "./features/diceSkins/diceSkins";
import { createAccountService } from "./features/accounts/accounts.service";
import { createDiscordSignIn } from "./features/accounts/discord";
import { createGoogleSignIn } from "./features/accounts/google";
import type { Mailer } from "./features/accounts/accounts.service";
import { createMailer } from "./features/accounts/mailer";

import { createNames } from "./features/accounts/names";
import type { SignIn } from "./features/accounts/signIn";
import { signInRoutes } from "./features/accounts/signIn.routes";
import { createSignInService } from "./features/accounts/signIn.service";
import { createCharacterRepository } from "./features/characters/characters.repository";
import { createCardRepository } from "./features/cards/cards.repository";
import { cardRoutes } from "./features/cards/cards.routes";
import { createFinderRepository } from "./features/finder/finder.repository";
import { finderRoutes } from "./features/finder/finder.routes";
import { createFinderService } from "./features/finder/finder.service";
import { createCardService } from "./features/cards/cards.service";
import { characterRoutes } from "./features/characters/characters.routes";
import { createMonsters } from "./features/characters/monsters";
import { createCharacterService } from "./features/characters/characters.service";
import { createChatRepository } from "./features/chat/chat.repository";
import { createBoard, createChatService } from "./features/chat/chat.service";
import { createHooks } from "./core/hooks";
import { startExtensions } from "./features/extensions/extensions";
import { chatSockets } from "./features/chat/chat.sockets";
import { createTargetService } from "./features/chat/targets.service";
import { startChatCleanup } from "./features/chat/cleanup";
import { roll } from "./features/chat/dice";
import { createCloudRepository } from "./features/cloud/cloud.repository";
import { cloudRoutes } from "./features/cloud/cloud.routes";
import { createCloudService } from "./features/cloud/cloud.service";
import { browserSource, cloudSource, copySource, createFiles, linkSource, siteSource } from "./features/cloud/files";
import { createGoogle } from "./features/cloud/google";
import { createOneDrive } from "./features/cloud/onedrive";
import { createChannelRepository } from "./features/discord/channel.repository";
import { channelRoutes } from "./features/discord/channel.routes";
import { createChannelService } from "./features/discord/channel.service";
import { createWebhooks, type Webhooks } from "./features/discord/webhooks";
import { createDrawingService } from "./features/drawings/drawings.service";
import { drawingSockets } from "./features/drawings/drawings.sockets";
import { createFightService, type FightService } from "./features/fight/fight.service";
import { fightSockets } from "./features/fight/fight.sockets";
import { createFriendRepository } from "./features/friends/friends.repository";
import { friendRoutes } from "./features/friends/friends.routes";
import { createFriendService } from "./features/friends/friends.service";
import { createHandoutRepository } from "./features/handouts/handouts.repository";
import { handoutRoutes } from "./features/handouts/handouts.routes";
import { createHandoutService, type HandoutService } from "./features/handouts/handouts.service";
import { createLibraryRepository } from "./features/library/library.repository";
import { libraryRoutes } from "./features/library/library.routes";
import { createLibraryService } from "./features/library/library.service";
import { createModerationRepository } from "./features/moderation/moderation.repository";
import { moderationRoutes } from "./features/moderation/moderation.routes";
import { createModerationService } from "./features/moderation/moderation.service";
import { createCyberTip, type CyberTip } from "./features/moderation/ncmec";
import { createRestartAlerts } from "./features/moderation/restart";
import { createServerStorage } from "./features/moderation/storage";
import { createOnline } from "./features/moderation/online";
import { createActivity } from "./features/moderation/activity";
import { createTermsRepository } from "./features/terms/terms.repository";
import { termsRoutes } from "./features/terms/terms.routes";
import { createTermsService } from "./features/terms/terms.service";
import { createMusicRepository } from "./features/music/music.repository";
import { createMusicService, type MusicService } from "./features/music/music.service";
import { musicSockets } from "./features/music/music.sockets";
import { createMacroRepository } from "./features/macros/macros.repository";
import { macroRoutes } from "./features/macros/macros.routes";
import { createMacroService } from "./features/macros/macros.service";
import { createNoteRepository } from "./features/notes/notes.repository";
import { noteRoutes } from "./features/notes/notes.routes";
import { createNoteService } from "./features/notes/notes.service";
import { createResourceRepository } from "./features/resources/resources.repository";
import { createResourceService } from "./features/resources/resources.service";
import { resourceSockets } from "./features/resources/resources.sockets";
import { createFogService, type FogService } from "./features/scene/fog.service";
import { fogSockets } from "./features/scene/fog.sockets";
import { createSightService, type SightService } from "./features/scene/sight.service";
import { shown } from "./features/fight/fight.rules";
import { createMapService } from "./features/scene/maps.service";
import { mapSockets } from "./features/scene/maps.sockets";
import { createSceneRepository } from "./features/scene/scene.repository";
import { sceneRoutes } from "./features/scene/scene.routes";
import { createSceneService } from "./features/scene/scene.service";
import { sceneSockets } from "./features/scene/scene.sockets";
import { createSceneStore } from "./features/scene/scene.store";
import { createTutorialRepository } from "./features/tutorial/tutorial.repository";
import { tutorialRoutes } from "./features/tutorial/tutorial.routes";
import { createTutorialService } from "./features/tutorial/tutorial.service";
import { createAccess } from "./features/sessions/access";
import { createJoiningRepository } from "./features/sessions/joining.repository";
import { joiningRoutes } from "./features/sessions/joining.routes";
import { createJoiningService } from "./features/sessions/joining.service";
import { createMemberRepository } from "./features/sessions/members.repository";
import { createMemberService } from "./features/sessions/members.service";
import { createSessionRepository } from "./features/sessions/sessions.repository";
import { createSessionService } from "./features/sessions/sessions.service";
import { joiningSockets, memberSockets, sessionSockets } from "./features/sessions/sessions.sockets";
import { lightGuard } from "./features/sessions/lightGuard";
import { createTokenService } from "./features/tokens/tokens.service";
import { createTokenViews } from "./features/tokens/tokens.view";
import { tokenSockets } from "./features/tokens/tokens.sockets";
import { transferSockets } from "./features/transfers/transfers.sockets";
import { createUndoRepository } from "./features/undo/undo.repository";
import { createUndoService, type UndoService } from "./features/undo/undo.service";
import { undoSockets } from "./features/undo/undo.sockets";

const PAGES = "http://localhost:5173";

/** In place of Google, Discord, email and NCMEC, for tests. */
type Outside = { google?: SignIn; discord?: SignIn; webhooks?: Webhooks; mailer?: Mailer; cybertip?: CyberTip };

export function createServerApp({
  google = createGoogleSignIn(), discord = createDiscordSignIn(), webhooks = createWebhooks(), mailer = createMailer(), cybertip = createCyberTip(),
}: Outside = {}) {
  const app = express();
  // In production cloudflared and Caddy sit in front, both on this machine: believe what they say about who's asking,
  // so each visitor has their own rate limit (and req.ip) instead of all sharing 127.0.0.1.
  app.set("trust proxy", "loopback");
  const httpServer = createServer(app);
  // a master's System tab sends the whole system (with its library of actions, up to a 4 MB file) in one message
  const io: AppServer = new Server(httpServer, { cors: { origin: PAGES, methods: ["GET", "POST"], credentials: true }, maxHttpBufferSize: 5 * 1024 * 1024 });

  app.use(cors({ origin: PAGES, credentials: true }));
  app.use("/api/admin/newsletter", express.json({ limit: "5mb" }));     // it may carry attachments
  app.use("/api/session-system", express.json({ limit: "5mb" }));        // a system file (up to 4 MB)
  app.use("/api/character-shadows", express.json({ limit: "3mb" }));     // a whole sheet (SHEET_SHADOW), in UTF-8
  app.use("/api/character-sheets", express.json({ limit: "1mb" }));      // a sheet to copy (LIMITS.copiedSheet)
  app.use(express.json());
  app.use(cookieParser());

  const isProd = process.env.NODE_ENV === "production";
  const limiter = (limit: number) =>
    rateLimit({ windowMs: 15 * 60 * 1000, limit: isProd ? limit : 1000, standardHeaders: true, legacyHeaders: false });
  app.use("/api/login", limiter(10));
  for (const way of ["google", "discord"]) {
    app.use(`/api/${way}/link`, limiter(10));
    app.use(`/api/${way}`, limiter(60));
  }
  app.use("/api/discord-channel", limiter(300));
  app.use("/api/register", limiter(10));
  app.use("/api/tutorial/try", limiter(10));                                   // a guest's try makes a table
  app.use("/api/forgot-password", limiter(5));
  app.use("/api/reset-password", limiter(10));
  app.use("/api/change-password", limiter(10));
  app.use("/api/reports", limiter(30));
  app.use("/api/admin/unlock", limiter(10));

  // ---------------------------------------------------------------- storage
  const db = createDb(pool);
  const accountRepo = createAccountRepository(db);
  const chatRepo = createChatRepository(db);
  const libraryRepo = createLibraryRepository(db);
  const memberRepo = createMemberRepository(db);
  const sceneRepo = createSceneRepository(db);
  const sessionRepo = createSessionRepository(db);
  const scenes = createSceneStore(sceneRepo);

  // ---------------------------------------------------------------- rules
  const live = createLive(io);
  const access = createAccess(memberRepo);
  const nameOf = createNames(accountRepo);

  const providers = [createGoogle(), createOneDrive()];       // the cloud storages people can link
  const cloud = createCloudService({ repo: createCloudRepository(db), providers });
  const tutorialFiles = path.resolve(__dirname, "../../web/assets/Tutorial");    // the tutorial library's files (tutorial.service.ts)
  const characterRepo = createCharacterRepository(db);
  const files = createFiles([linkSource, browserSource, copySource(characterRepo.copiedSheet), siteSource(tutorialFiles), ...providers.map(p => cloudSource(p, cloud))]);
  const sendFile = files.send;
  const library = createLibraryService({ repo: libraryRepo, files });

  const signOut = (id: number, times: number) => { endLogins(id, times); void live.signOut(id); };
  const accounts = createAccountService({ repo: accountRepo, mail: mailer, endLogins: signOut });
  const moderationRepo = createModerationRepository(db);
  const restart = createRestartAlerts({ io, log: moderationRepo.log });
  const storage = createServerStorage(db);
  const online = createOnline({ io, tableName: async id => (await sessionRepo.find(id))?.name ?? null });
  const activity = createActivity(db);
  const terms = createTermsService({ repo: createTermsRepository(db), log: moderationRepo.log });
  const moderation = createModerationService({
    repo: moderationRepo, visible: libraryRepo.visible, checkPassword: accounts.checkPassword, endLogins: signOut,
    sendNews: mailer.sendNews, cybertip, appUrl: process.env.APP_URL ?? PAGES,
  });
  const signIns = [createSignInService({ repo: accountRepo, way: "google", outside: google }), createSignInService({ repo: accountRepo, way: "discord", outside: discord })];
  const friends = createFriendService({ repo: createFriendRepository(db), people: accountRepo, tell: ids => live.toUsers(ids, "friends:changed") });
  const joiningRepo = createJoiningRepository(db);
  const channel = createChannelService({
    repo: createChannelRepository(db), webhooks, access, live, sessions: sessionRepo, linkRole: joiningRepo.linkRole,
    library: libraryRepo, read: files.read, app: process.env.APP_URL ?? PAGES,
  });
  const tutorial = createTutorialService({ repo: createTutorialRepository(db), maps: sceneRepo, store: scenes, access, log: moderationRepo.log, library: libraryRepo, dir: tutorialFiles });
  const sessions = createSessionService({ repo: sessionRepo, access, live, scheduled: channel.scheduled, leaving: channel.leaving,
    clearing: async id => {
      const stood = [...(await scenes.allTokensOf(id)).map(t => t.character), ...await log.charactersOf(id)];
      return async () => { scenes.forget(id); await characters.tidy(stood); };
    },
    lightStart: (id, lang) => resourceRepo.addLight(id, lang === "pt" ? "PV" : "HP") });
  const members = createMemberService({ repo: memberRepo, sessions: sessionRepo, people: accountRepo, access, live });
  const joining = createJoiningService({
    repo: joiningRepo, sessions: sessionRepo, people: accountRepo, access, live, mail: mailer, appUrl: process.env.APP_URL ?? PAGES,
    members: { invitation: memberRepo.invitation, refresh: members.refresh },
    blocks: { ownerOf: sessionRepo.ownerOf, blocks: friends.blocks },
  });
  const characters = createCharacterService({
    repo: characterRepo, library: libraryRepo, read: files.read, access, live,
    scenes: { tokensOf: scenes.tokensOf, allTokensOf: scenes.allTokensOf, tablesWith: sceneRepo.tablesWith, system: async id => (await scenes.table(id)).system,
      standing: async ids => {
        const now = scenes.inMemory(), saved = await sceneRepo.tablesWith(ids), waiting = await log.waiting(ids);      // a deleted token may come back
        return new Set(ids.filter(id => now.characters.has(id) || waiting.has(id) || saved.get(id)?.some(s => !now.tables.has(s.id))));
      } },
  });
  const resourceRepo = createResourceRepository(db);
  const views = createTokenViews({
    scenes, access, live, resources: id => resourceRepo.list(id),
    knowers: (...a) => sight.knowers(...a), fell: (...a) => fight.fell(...a),
  });
  const sight: SightService = createSightService({ scenes, access, live, views, order: shown });
  live.onRole(sight.know);
  const scene = createSceneService({
    scenes, library: libraryRepo, access, live, changed: sight.refresh, downs: views.resettle, regrid: (...a) => fog.review(...a),
    looked: (id, map) => sight.check(id, map).finish(),
    // a character made from a dropped picture gets it once it's in the library
    sourced: async (id, assetId, lib) => {
      for (const t of await scenes.allTokensOf(id)) if (t.character && t.asset?.assetId === assetId) await characters.takePicture(t.character, lib, t.crop);
    },
    elsewhere: {
      sourceOf: async (...a) => await handouts.sourceOf(...a) ?? await music.sourceOf(...a),
      attachSource: async (...a) => { await handouts.attachSource(...a); await music.attachSource(...a); },
    },
  });
  const handouts: HandoutService = createHandoutService({ repo: createHandoutRepository(db), access, live, cleanAsset: scene.cleanAsset, shown: channel.shown });
  const music: MusicService = createMusicService({ repo: createMusicRepository(db), access, live, cleanAsset: scene.cleanAsset });
  const hooks = createHooks();
  hooks.on("chat", ({ sessionId, message }) => channel.said(sessionId, message));
  const board = createBoard({ repo: chatRepo, live, hooks });
  startExtensions(process.env.EXTENSIONS, { hooks, announce: (sessionId, body) => board.announce(sessionId, body) });
  const fight: FightService = createFightService({ scenes, access, live, roll, sight,
    views: { ...views, tell: (...a) => { log.heard(a[2].id, a[4]); return views.tell(...a); } },
    announce: board.announce, hooks, resources: id => resourceRepo.list(id),
    dropArea: (...a) => drawings.drop(...a), ask: (...a) => targets.ask(...a), unask: (...a) => targets.unask(...a) });
  const fog: FogService = createFogService({ scenes, access, live, sight });
  const maps = createMapService({ scenes, access, live, sight, fight, fog, cleanAsset: scene.cleanAsset, resources: id => resourceRepo.list(id), tidy: characters.tidy });
  scenes.onChange(maps.touched);
  const drawings = createDrawingService({ scenes, live, knowers: sight.knowers, sees: sight.sees, gone: (...a) => fight.areaGone(...a),
    zoned: (id, scene) => sight.check(id, scene).finish() });
  const tokens = createTokenService({
    scenes, access, cleanAsset: scene.cleanAsset, sight, fog, resources: id => resourceRepo.list(id),
    characters: {
      takePicture: characters.takePicture, keep: characters.keep,
      isOwn: async (who, id) => (who.guest ? tutorial.granted(`g:${who.guest.id}`, id) : characters.isOwn(who.userId, id)),
    },
    gone: async (...a) => { await drawings.forget(...a); await fight.forget(...a); },
    left: (...a) => fight.left(...a),
    wear: (...a) => fight.wear(...a),
    turn: (...a) => fight.take(...a),
  });
  // an applied roll is one of the last changes too
  const told: typeof board = {
    ...board,
    post: async (...a) => { const m = await board.post(...a); log.rolled(a[0], m); return m; },
    changed: async (id, m) => { await board.changed(id, m); log.rolled(id, m); },
  };
  const targets = createTargetService({ scenes, sight, views, board: told, repo: chatRepo, resources: id => resourceRepo.list(id), drawings, fight, turn: (...a) => fight.take(...a),
    cells: { missingCells: characters.missingCells, spendCells: characters.spendCells, carryCells: characters.carryCells, log: (...a) => log.spent(...a) },
    roleOf: (id, owner) => access.roleOf(id, identityOf(owner)) });
  const log: UndoService = createUndoService({
    repo: createUndoRepository(db), scenes, access, live, resources: id => resourceRepo.list(id), views, sight, fog, fight,
    removeTokens: tokens.remove, setRoll: targets.set, cells: characters.carryCells, tidy: characters.tidy,
  });
  const resources = createResourceService({ repo: resourceRepo, access, live, saved: async id => { await sight.refresh(id); await views.resettle(id); } });
  const macros = createMacroService({ repo: createMacroRepository(db), access, live });
  const notes = createNoteService({ repo: createNoteRepository(db), access, live, people: accountRepo, mode: sessions.mode });
  const skins = createDiceSkins({ db, dir: path.resolve(__dirname, "../../web/assets/Dice"), namesDir: path.resolve(__dirname, "../../web/assets/claimDice"), log: moderationRepo.log });
  const chat = createChatService({
    skinOf: id => skins.thrownBy(id),
    repo: chatRepo, access, board, live, command: fight.command, system: async id => (await scenes.table(id)).system,
    people: async id => [
      ...(await scenes.of(id).then(map => [...map.tokens.values()].filter(t => sight.partySees(id, map, t)))).map(t => ({ name: t.name.trim(), key: t.owner })),
      ...(await memberRepo.list(id)).map(m => ({ name: m.name, key: m.k }))],
  });

  // ---------------------------------------------------------------- pages ask (HTTP)
  for (const signIn of signIns) app.use(`/api/${signIn.way}`, signInRoutes({ signIn }));
  app.use("/api/discord-channel", channelRoutes({ channel }));
  app.use("/api", accountRoutes({ accounts }));
  app.use("/api", diceSkinRoutes({ skins }));
  app.use("/api/friends", friendRoutes({ friends }));
  const cardRepo = createCardRepository(db);
  app.use("/api", cardRoutes({ cards: createCardService({ repo: cardRepo }), sendFile }));
  app.use("/api", finderRoutes({ finder: createFinderService({ repo: createFinderRepository(db), access, pictureOf: cardRepo.pictureFile }), sendFile }));
  app.use("/api", cloudRoutes({ cloud }));
  app.use("/api", libraryRoutes({ library, sendFile }));
  app.use("/api", characterRoutes({ characters, monsters: createMonsters({ read: files.read }), sendFile }));
  app.use("/api", joiningRoutes({ joining }));
  app.use("/api", sceneRoutes({ scene, sendFile, access, resources, macros }));
  app.use("/api", noteRoutes({ notes }));
  app.use("/api", macroRoutes({ macros }));
  app.use("/api", handoutRoutes({ handouts }));
  app.use("/api", moderationRoutes({ moderation, terms, sendFile, restart, online, activity, tutorial, skins, storage }));
  app.use("/api", termsRoutes({ terms }));
  app.use("/api", tutorialRoutes({ tutorial }));

  // ---------------------------------------------------------------- tables talk (sockets)
  const features = [
    lightGuard({ mode: sessions.mode }),          // first: before the features below hear what a light table refuses
    sessionSockets({ sessions }),
    memberSockets({ members }),
    joiningSockets({ joining }),
    sceneSockets({ scene, maps, sight, access, sessions, played: characters.played }),
    mapSockets({ maps, nameOf }),
    fogSockets({ fog }),
    tokenSockets({ tokens, views, sight, live, nameOf, log, tidy: characters.tidy }),
    resourceSockets({ resources }),
    fightSockets({ fight, nameOf, log, post: board.post }),
    drawingSockets({ drawings, nameOf }),
    musicSockets({ music }),
    chatSockets({ chat, targets, nameOf }),
    undoSockets({ log }),
    transferSockets({ io }),
  ];
  io.use(identifySocket);
  io.on("connection", socket => {
    protect(socket);          // first: before any feature listens
    gate(socket);
    socket.on("error", err => console.warn("[socket]", socket.id, err.message));
    for (const listen of features) listen(socket);
    restart.greet(socket);
  });

  return {
    app, httpServer, io,
    /** Work that goes on by itself; the database must be up to date. */
    startJobs() { startChatCleanup(chatRepo); tutorial.startCleanup(); void characters.tidy(null); },
    /** Which logins don't count anymore; call before anyone comes, once the database is up to date. */
    async loadLogins() { for (const { id, times } of await accountRepo.loginsEnded()) endLogins(id, times); },
    /** Saves what's still waiting, before the process ends. */
    flush: () => scenes.flush(),
  };
}
