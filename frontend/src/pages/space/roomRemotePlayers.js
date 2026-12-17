import { createLocomotionBlend, sampleLocomotion } from "./locomotionBlend.js";
import * as THREE from "three";
import { portableDefinition } from "../../features/group-space/furnitureCatalog.js";
import { hasSeatScreenShare } from "../../features/group-space/realtime/protocol.js";
import { createWalkingCharacters } from "../../../public/sparring-arena/src/walking-characters.js";
import { drawClubhouseAvatar, placeAvatarProp } from "./clubhouseAvatar.js";
import { placeSpeechAboveHead } from "./roomSpeech.js";
import { localToWorld } from "./assetCustomization.js";
import { getRoomLayout } from "./roomLayout.js";
import { animateMascot, createMascot, createWalkProp, disposeObject, poseMascotGrip, walkPropBaseOffset } from "./roomModels.js";
import { placedItemElevation } from "./roomState.js";
import { createCupLift, cupLiftAmount, isCup } from "./cupLift.js";
import { fitSeatedAvatar } from "./seatedAvatar.js";
import { consumptionFrame, detectHeldConsumption } from "./heldConsumption.js";
import { usableSurfaceAnchor } from "./roomCapabilities.js";
import { highlightRadius, indexProximityHighlights } from "./proximityHighlights.js";
import { createRoomPlayEffects, projectilePosition } from "./roomPlayEffects.js";
import { attackGesture, impactGesture, samplePlayerGestures } from "./snowAvatarPose.js";

export function thrownItemPosition(item, now) {
  if (item.location !== "THROWN" || !item.velocity || item.startedAt === null) return item.position;
  const elapsed = Math.max(0, Math.min(3, (now - item.startedAt) / 1000));
  const point = projectilePosition(item.position, item.velocity, elapsed);
  point.y = Math.max(0.08, point.y);
  return point;
}

function sharedItemPlacement(item, room, now) {
  if (item.location !== "SURFACE") return { position: thrownItemPosition(item, now) };
  const furniture = room?.items.find((asset) => asset.id === item.assetId);
  const anchor = furniture && usableSurfaceAnchor(furniture.kind, item.slot);
  if (!anchor) return null;
  return { furniture, position: { ...localToWorld(furniture, anchor.x, anchor.z),
    y: placedItemElevation(furniture, room) + anchor.y * (furniture.scaleY ?? 1) } };
}

function nameLabel(name) {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 80;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.font = "500 36px sans-serif"; context.textAlign = "center";
  context.lineWidth = 7; context.lineJoin = "round"; context.strokeStyle = "rgba(20,25,32,0.9)"; context.fillStyle = "#ffffff";
  context.strokeText(name, 256, 50, 490); context.fillText(name, 256, 50, 490);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false, toneMapped: false }));
  sprite.position.y = 2.12; sprite.scale.set(2.1, 0.33, 1);
  return sprite;
}

export function createRemotePlayers(scene, render, getRoom = () => null, prepareAvatarMaterial = () => {}, getFirstPersonCamera = () => null, setLocalSnowPose = () => {}, placeAvatarVideo = () => {}) {
  const layer = new THREE.Group();
  layer.name = "room-realtime-participants";
  scene.add(layer);
  const players = new Map();
  const objects = new Map();
  const consumptions = new Map();
  const playEffects = createRoomPlayEffects(layer, getFirstPersonCamera);
  const gestures = new Map();
  function clearPlay() {
    playEffects.clear();
    gestures.clear();
    setLocalSnowPose(null);
  }
  let unsubscribePlay;
  const headTop = new THREE.Vector3();
  const headCenter = new THREE.Vector3();
  let previousState;
  let characters;
  let avatarCapacity = 0;
  let drawnAvatars = 0;
  let store;
  let portableHighlightSettings, indexedItems, indexedRoom, nearbyItems;
  let speechMessages = [];
  let makeSpeech;
  let frame = 0;
  let animateUntil = 0;
  let disposed = false;
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  function remove(map, id) {
    const entry = map.get(id);
    if (map === players) placeAvatarVideo(id, null);
    if (entry) disposeObject(entry.model);
    map.delete(id);
  }
  function updateSpeech(memberId, player) {
    const message = speechMessages.find((entry) => String(entry.memberId) === memberId);
    if (message?.content === player.speech?.content && message?.memberName === player.speech?.memberName) return;
    if (player.bubble) disposeObject(player.bubble);
    player.speech = message;
    player.bubble = message ? makeSpeech(message) : null;
    if (player.label) player.label.visible = !player.bubble;
    if (player.bubble) {
      player.bubble.visible = false;
      player.model.add(player.bubble);
      if (!frame) frame = requestAnimationFrame(animate);
    }
  }
  function refresh() {
    if (!store) return;
    const state = store.getState();
    const visiblePlayers = state.participants.filter((actor) => actor.memberId !== state.selfId);
    const ids = new Set(visiblePlayers.map((actor) => actor.memberId));
    for (const id of players.keys()) if (!ids.has(id)) remove(players, id);
    const sameRoom = previousState?.roomEpoch === state.roomEpoch &&
      previousState?.connectionGeneration === state.connectionGeneration && previousState?.layoutRevision === state.layoutRevision;
    const snapshot = state.type === "ROOM_SNAPSHOT";
    if (!sameRoom || snapshot) consumptions.clear();
    // The return snapshot follows the impact event. Keep the snow already drawn on the player's camera.
    if (!sameRoom || previousState?.catalogGeneration !== state.catalogGeneration || (snapshot && !state.snowballReturn)) clearPlay();
    for (const id of gestures.keys()) if (!ids.has(id) && id !== state.selfId) gestures.delete(id);
    for (const id of consumptions.keys()) if (!ids.has(id)) consumptions.delete(id);
    const itemMap = new Map(state.items.map((item) => [item.id, item]));
    for (const actor of visiblePlayers) {
      const nextConsumption = detectHeldConsumption(previousState, state, actor.memberId);
      if (nextConsumption) consumptions.set(actor.memberId, nextConsumption);
      let consumption = consumptions.get(actor.memberId);
      if (consumption && (actor.heldItemId !== consumption.item.id && !(consumption.lastBite && !actor.heldItemId) ||
        !consumptionFrame(consumption, store.serverNow(), reduceMotion?.matches).active)) {
        consumptions.delete(actor.memberId);
        consumption = null;
      }
      const sharingFromSeat = hasSeatScreenShare(state, actor.memberId);
      const held = sharingFromSeat ? null : consumption?.item.kind ?? itemMap.get(actor.heldItemId)?.kind ?? null;
      const greeting = actor.emote?.expiresAt > store.serverNow();
      const heldRemaining = itemMap.get(actor.heldItemId)?.remaining ?? 1;
      const personalized = Boolean(actor.avatarAppearance);
      const appearance = JSON.stringify([actor.avatarColor, actor.avatarAppearance, actor.displayName, Boolean(actor.seat), held, sharingFromSeat, !personalized && greeting]);
      if (players.get(actor.memberId)?.appearance === appearance) continue;
      const previous = players.get(actor.memberId);
      const cupLift = previous?.held === held && previous.seated === Boolean(actor.seat) ? previous.cupLift : createCupLift();
      if (!previous) cupLiftAmount(cupLift, Boolean(actor.seat && actor.pose === "drinking" && isCup(held)), performance.now(), true);
      remove(players, actor.memberId);
      const model = personalized ? new THREE.Group()
        : createMascot({ color: actor.avatarColor, pose: actor.seat ? "seated" : greeting ? "greeting" : "standing", held });
      if (!personalized) model.traverse((object) => prepareAvatarMaterial(object.material));
      model.name = `remote-player-${actor.memberId}`;
      const label = nameLabel(actor.displayName);
      if (label) model.add(label);
      const prop = held ? createWalkProp(held, actor.avatarColor) : null;
      if (prop) {
        prop.traverse((object) => prepareAvatarMaterial(object.material));
        const grip = prop.getObjectByName("first-person-grip");
        if (grip) grip.visible = false;
        prop.name = "shared-held-prop";
        if (held === "cookie") prop.scale.setScalar(Math.max(0.2, Math.sqrt(heldRemaining)));
        const liquid = prop.getObjectByName("cup-liquid");
        if (liquid) liquid.position.y = 0.04 + heldRemaining * 0.112;
        (personalized ? model : model.getObjectByName("mascot-held-anchor")).add(prop);
      }
      const player = { model, appearance, prop, held, sharingFromSeat, label, seated: Boolean(actor.seat), cupLift, locomotionBlend: previous?.locomotionBlend ?? createLocomotionBlend() };
      updateSpeech(actor.memberId, player);
      layer.add(model); players.set(actor.memberId, player);
    }
    previousState = state;
    const avatarCount = visiblePlayers.filter((actor) => actor.avatarAppearance).length;
    if (avatarCount > avatarCapacity) {
      characters?.dispose();
      avatarCapacity = Math.max(4, avatarCount, avatarCapacity * 2);
      characters = createWalkingCharacters(layer, avatarCapacity, { lightweight: true, prepareMaterial: prepareAvatarMaterial });
      drawnAvatars = 0;
    }
    const visibleItems = state.items.filter((item) => ["WORLD", "SURFACE", "THROWN"].includes(item.location));
    const itemIds = new Set(visibleItems.map((item) => item.id));
    for (const id of objects.keys()) if (!itemIds.has(id)) remove(objects, id);
    for (const item of visibleItems) {
      if (objects.get(item.id)?.kind === item.kind) continue;
      remove(objects, item.id);
      const model = createWalkProp(item.kind, "#536bd6");
      model.traverse((object) => prepareAvatarMaterial(object.material));
      model.name = `shared-item-${item.id}`;
      const grip = model.getObjectByName("first-person-grip");
      if (grip) grip.visible = false;
      layer.add(model); objects.set(item.id, { model, kind: item.kind });
      indexedItems = undefined;
    }
    animateUntil = performance.now() + 250;
    if (!frame) frame = requestAnimationFrame(animate);
  }
  function animate(time) {
    frame = 0;
    if (disposed || !store) return;
    const state = store.getState();
    const serverNow = store.serverNow();
    let expiredConsumption = false;
    for (const [id, consumption] of consumptions) {
      if (!consumptionFrame(consumption, serverNow, reduceMotion?.matches).active) {
        consumptions.delete(id); expiredConsumption = true;
      }
    }
    if (expiredConsumption) refresh();
    const room = getRoom();
    const itemById = new Map(state.items.map((item) => [item.id, item]));
    if (unsubscribePlay && store.getStatus().status !== "connected") clearPlay();
    let active = playEffects.update(serverNow, reduceMotion?.matches) || time < animateUntil;
    let avatarIndex = 0;
    for (const actor of state.participants) {
      const gesture = gestures.get(actor.memberId);
      const pose = samplePlayerGestures(gesture, serverNow, reduceMotion?.matches);
      if (gesture && !pose) gestures.delete(actor.memberId);
      if (gesture && actor.memberId === state.selfId) setLocalSnowPose(pose);
      active ||= Boolean(pose);
      const entry = players.get(actor.memberId);
      if (!entry) continue;
      const sampled = store.interpolate(actor.memberId) ?? actor;
      const fit = actor.seat ? fitSeatedAvatar(room, actor.seat) : null;
      entry.model.visible = !actor.seat || Boolean(fit);
      if (!entry.model.visible) continue;
      const position = fit?.position ?? sampled.position;
      entry.model.position.set(position.x, position.y, position.z);
      entry.model.scale.setScalar(fit?.scale ?? 1);
      entry.model.rotation.y = Math.PI - (fit?.yaw ?? sampled.yaw);
      const locomotion = actor.seat ? "idle" : sampled.locomotion;
      const motion = sampleLocomotion(entry.locomotionBlend, locomotion, time, Boolean(actor.seat) || reduceMotion?.matches);
      active ||= motion.active;
      const greeting = actor.emote?.expiresAt > serverNow;
      const raised = Boolean(actor.seat && actor.pose === "drinking" && isCup(entry.held));
      const consumption = consumptions.get(actor.memberId);
      const eating = consumptionFrame(consumption, serverNow, reduceMotion?.matches);
      const amount = Math.max(eating.lift, cupLiftAmount(entry.cupLift, raised, time, reduceMotion?.matches));
      active ||= eating.active;
      if (actor.avatarAppearance) {
        const moving = locomotion === "walking" || locomotion === "running";
        const phase = serverNow * (locomotion === "running" ? 0.009 : 0.006);
        const hands = drawClubhouseAvatar(characters, avatarIndex++, actor.avatarAppearance,
          entry.model.position, entry.model.scale.x, entry.model.rotation.y, {
            seated: Boolean(actor.seat), locomotion, stride: moving ? Math.sin(phase) : 0,
            held: entry.held, sharingFromSeat: entry.sharingFromSeat, lift: entry.sharingFromSeat ? 0 : amount,
            consume: eating.lift, greeting, time: serverNow, motion, snowPose: pose,
          }, entry.bubble ? headTop : null);
        if (entry.prop) placeAvatarProp(entry.prop, hands, entry.held, entry.model.scale.x);
        placeAvatarVideo(actor.memberId, entry.model, characters.headPosition(headCenter), layer);
      } else {
        animateMascot(entry.model, locomotion, serverNow, motion, pose);
        if (entry.prop) poseMascotGrip(entry.model, entry.held, Boolean(actor.seat), amount, eating.lift);
        placeAvatarVideo(actor.memberId, entry.model);
      }
      if (entry.bubble) {
        placeSpeechAboveHead(entry.bubble, actor.avatarAppearance ? headTop : null);
        entry.bubble.visible = true;
      }
      if (entry.prop) {
        entry.prop.visible = !eating.active || eating.visible;
        const remaining = eating.active ? eating.remaining : itemById.get(actor.heldItemId)?.remaining ?? 1;
        if (entry.held === "cookie") entry.prop.scale.setScalar(Math.max(0.2, Math.sqrt(remaining)));
        const liquid = entry.prop.getObjectByName("cup-liquid");
        if (liquid) liquid.position.y = 0.04 + remaining * 0.112;
        active ||= time < entry.cupLift.until;
      }
      if (greeting) {
        const hand = entry.model.getObjectByName("greeting-hand");
        if (hand) hand.rotation.z = 0.21 + Math.sin(serverNow / 140) * 0.35;
        active = true;
      } else if (actor.emote && entry.model.getObjectByName("greeting-hand")) refresh();
    }
    for (let index = avatarIndex; index < drawnAvatars; index++) characters.hide(index);
    drawnAvatars = avatarIndex;
    for (const item of state.items) {
      const entry = objects.get(item.id);
      if (!entry) continue;
      const placement = sharedItemPlacement(item, room, serverNow);
      entry.model.visible = Boolean(placement);
      if (!placement) continue;
      const { furniture, position } = placement;
      const fit = furniture ? Math.min(1, furniture.scaleX ?? 1, furniture.scaleY ?? 1, furniture.scaleZ ?? 1) : 1;
      const size = fit * (item.kind === "cookie" ? Math.max(0.2, Math.sqrt(item.remaining)) : 1);
      const baseOffset = item.location === "THROWN" ? 0 : walkPropBaseOffset(item.kind) * size;
      entry.model.position.set(position.x, position.y + baseOffset, position.z);
      entry.model.rotation.y = (furniture?.rotation ?? 0) * Math.PI / 2;
      entry.model.scale.setScalar(size);
      const liquid = entry.model.getObjectByName("cup-liquid");
      if (liquid) liquid.position.y = 0.04 + item.remaining * 0.112;
      active ||= item.location === "THROWN";
    }
    render();
    if (active && !frame) frame = requestAnimationFrame(animate);
  }
  function pickupTarget(item, room, layout) {
    if ((item.location !== "WORLD" && item.location !== "SURFACE") || !portableDefinition(item.kind)) return undefined;
    const placement = sharedItemPlacement(item, room);
    if (!placement) return undefined;
    const { furniture, position } = placement;
    const mezzanine = layout?.mezzanine?.height;
    return {
      id: `shared-${item.id}`, itemId: item.id, x: position.x, z: position.z,
      floor: (furniture ? furniture.level === 1 : position.y >= mezzanine - 0.2) ? mezzanine ?? 0 : layout?.groundElevation ?? 0,
      minY: position.y - 0.1, maxY: position.y + 0.35,
      width: 0.45, depth: 0.45, label: "물건 집기", action: "space_item_pick_up", sharedItem: true
    };
  }

  return {
    cullProps(occlusion) {
      if (!layer.visible) return;
      for (const { model } of objects.values()) occlusion.hideProp(model);
      for (const { model, prop } of players.values()) {
        if (model.visible && prop) occlusion.hideProp(prop);
      }
    },
    setSpeech(messages, factory) {
      speechMessages = messages;
      makeSpeech = factory;
      for (const [memberId, player] of players) updateSpeech(memberId, player);
    },
    setVisible(value) { layer.visible = value; if (!value) clearPlay(); },
    setStore(next) {
      if (store !== next) {
        previousState = undefined;
        consumptions.clear();
        clearPlay();
        unsubscribePlay?.();
        unsubscribePlay = next?.subscribePlay?.((event) => {
          if (!layer.visible) return;
          const state = next.getState();
          const now = next.serverNow();
          playEffects.add(event, state, now);
          const action = attackGesture(event, now);
          if (action) gestures.set(event.actorId, { ...gestures.get(event.actorId), action });
          if (event.targetId) {
            const target = state.participants.find(actor => actor.memberId === event.targetId);
            const attacker = state.participants.find(actor => actor.memberId === event.actorId);
            const hit = impactGesture(event, target, attacker, now);
            if (hit) gestures.set(event.targetId, { ...gestures.get(event.targetId), hit });
          }
          if (!frame) frame = requestAnimationFrame(animate);
        });
      }
      store = next;
      if (!store) {
        for (const id of players.keys()) remove(players, id);
        for (const id of objects.keys()) remove(objects, id);
        for (let index = 0; index < drawnAvatars; index++) characters.hide(index);
        drawnAvatars = 0;
      }
      refresh();
    },
    refresh,
    setProximityHighlights(settings) {
      portableHighlightSettings = settings && Object.keys(settings).some(key =>
        key.startsWith("portable:") && highlightRadius(settings, key)) ? settings : undefined;
      indexedItems = indexedRoom = nearbyItems = undefined;
      return Boolean(portableHighlightSettings);
    },
    nearbyHighlights(position) {
      if (!layer.visible || !portableHighlightSettings || !store) return undefined;
      const items = store.getState().items;
      const room = getRoom();
      if (items !== indexedItems || room !== indexedRoom) {
        const layout = room && getRoomLayout(room);
        const candidates = [];
        for (const item of items) {
          const object = objects.get(item.id)?.model;
          const radius = highlightRadius(portableHighlightSettings, `portable:${item.kind}`);
          if (!object || !radius) continue;
          const target = pickupTarget(item, room, layout);
          if (target) candidates.push({ id: target.id, x: target.x, y: target.floor, z: target.z, radius, object });
        }
        nearbyItems = indexProximityHighlights(candidates);
        indexedItems = items;
        indexedRoom = room;
      }
      return nearbyItems?.(position);
    },
    targets() {
      if (!store) return [];
      const room = getRoom();
      const layout = room && getRoomLayout(room);
      return store.getState().items.map(item => pickupTarget(item, room, layout)).filter(Boolean);
    },
    dispose() {
      disposed = true;
      unsubscribePlay?.();
      clearPlay();
      cancelAnimationFrame(frame);
      characters?.dispose();
      for (const id of players.keys()) placeAvatarVideo(id, null);
      disposeObject(layer);
      players.clear();
      objects.clear();
    }
  };
}
