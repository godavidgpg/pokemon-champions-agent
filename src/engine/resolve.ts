/** 표본 세트로 인스턴스를 채워 넣기. 세트 미상 입력을 메타 표본으로 보강(기획서 §2-C). */
import { db, resolveSpeciesId, resolveMoveId } from "../db/index.js";
import type { PokemonInstance } from "../types.js";

/** moves/item/ability/ev/nature 가 비어 있으면 sample_sets[0] 로 보강한다. 한국어/영문 이름 모두 허용. */
export function resolveInstance(inst: PokemonInstance): PokemonInstance {
  const speciesId = resolveSpeciesId(inst.species);
  const species = db.species(speciesId);
  const set = species.sample_sets?.[0];
  const moves = inst.moves && inst.moves.length > 0 ? inst.moves : (set?.moves ?? []);
  const resolved: PokemonInstance = {
    ...inst,
    species: speciesId, // 내부적으로 영문 id 로 통일
    level: inst.level || db.level(),
    ability: inst.ability ?? set?.ability ?? species.abilities[0],
    item: inst.item ?? set?.item,
    tera: inst.tera ?? set?.tera,
    moves: moves.map(resolveMoveId),
    ev: inst.ev ?? set?.ev,
    nature: inst.nature ?? set?.nature,
  };
  return resolved;
}
