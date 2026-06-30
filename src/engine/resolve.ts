/** 표본 세트로 인스턴스를 채워 넣기. 세트 미상 입력을 메타 표본으로 보강(기획서 §2-C). */
import { db } from "../db/index.js";
import type { PokemonInstance } from "../types.js";

/** moves/item/ability/ev/nature 가 비어 있으면 sample_sets[0] 로 보강한다. */
export function resolveInstance(inst: PokemonInstance): PokemonInstance {
  const species = db.species(inst.species);
  const set = species.sample_sets?.[0];
  const resolved: PokemonInstance = {
    ...inst,
    level: inst.level || db.level(),
    ability: inst.ability ?? set?.ability ?? species.abilities[0],
    item: inst.item ?? set?.item,
    tera: inst.tera ?? set?.tera,
    moves: inst.moves && inst.moves.length > 0 ? inst.moves : (set?.moves ?? []),
    ev: inst.ev ?? set?.ev,
    nature: inst.nature ?? set?.nature,
  };
  return resolved;
}
