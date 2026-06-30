/** 로컬 지식베이스 로더 (기획서 §4). 모든 JSON 을 읽어 타입드 접근자로 노출. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { SpeciesData, Move, Ability, Item, TypeName } from "../types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, "..", "..", "data");

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(join(DATA, file), "utf8")) as T;
}

type RawDict<T> = Record<string, T> & { _comment?: string };

function stripComment<T>(dict: RawDict<T>): Record<string, T> {
  const { _comment, ...rest } = dict;
  return rest as Record<string, T>;
}

const speciesDict = stripComment(readJson<RawDict<SpeciesData>>("pokemon.json"));
const moveDict = stripComment(readJson<RawDict<Move>>("moves.json"));
const abilityDict = stripComment(readJson<RawDict<Ability>>("abilities.json"));
const itemDict = stripComment(readJson<RawDict<Item>>("items.json"));

export type TypeChart = Record<TypeName, Partial<Record<TypeName, number>>>;
const typeChartRaw = readJson<RawDict<Partial<Record<TypeName, number>>>>("typechart.json");
export const typeChart = stripComment(typeChartRaw) as TypeChart;

export interface RegulationFile {
  current: string;
  format: "singles" | "doubles";
  level: number;
  regulations: Record<
    string,
    {
      label: string;
      mega_allowed: boolean;
      tera_allowed: boolean;
      restricted_limit: number;
      banned: string[];
      allowed: string[];
    }
  >;
}
export const regulationFile = readJson<RegulationFile>("regulation.json");

export const db = {
  species(id: string): SpeciesData {
    const s = speciesDict[id];
    if (!s) throw new Error(`Unknown species: ${id}`);
    return s;
  },
  hasSpecies(id: string): boolean {
    return id in speciesDict;
  },
  move(id: string): Move {
    const m = moveDict[id];
    if (!m) throw new Error(`Unknown move: ${id}`);
    return m;
  },
  ability(id?: string): Ability | undefined {
    return id ? abilityDict[id] : undefined;
  },
  item(id?: string): Item | undefined {
    return id ? itemDict[id] : undefined;
  },
  allSpecies(): SpeciesData[] {
    return Object.values(speciesDict);
  },
  /** 현재 레귤레이션에서 사용 가능한지 (기획서 §1 "현재 레귤레이션" 필터). */
  isLegal(speciesId: string, regId = regulationFile.current): boolean {
    const reg = regulationFile.regulations[regId];
    if (!reg) return true;
    if (reg.banned.includes(speciesId)) return false;
    if (reg.allowed.length > 0 && !reg.allowed.includes(speciesId)) return false;
    return true;
  },
  level(): number {
    return regulationFile.level;
  },
};
