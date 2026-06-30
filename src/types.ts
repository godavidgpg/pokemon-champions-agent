/** 포켓몬 챔피언스 추론 엔진 공용 타입. 기획서 §4 스키마 기반. */

export type TypeName =
  | "Normal" | "Fire" | "Water" | "Electric" | "Grass" | "Ice"
  | "Fighting" | "Poison" | "Ground" | "Flying" | "Psychic" | "Bug"
  | "Rock" | "Ghost" | "Dragon" | "Dark" | "Steel" | "Fairy";

export type MoveCategory = "Physical" | "Special" | "Status";

export type StatKey = "hp" | "atk" | "def" | "spa" | "spd" | "spe";
export type BoostKey = "atk" | "def" | "spa" | "spd" | "spe";
export type StatTable = Record<StatKey, number>;
export type BoostTable = Partial<Record<BoostKey, number>>;

export type StatusName =
  | "brn" // 화상
  | "par" // 마비
  | "psn" // 독
  | "tox" // 맹독
  | "slp" // 잠듦
  | "frz" // 얼음
  | null;

export interface Move {
  id: string;
  name_ko: string;
  type: TypeName;
  category: MoveCategory;
  power: number; // status 기술은 0
  accuracy: number; // 0~100, 필중은 101
  pp: number;
  priority: number;
  /** 다중 타격 기술이면 [min,max] */
  hits?: [number, number];
  flags?: string[]; // 예: "contact", "sound", "punch"
  notes?: string;
}

export interface Ability {
  id: string;
  name_ko: string;
  notes?: string;
}

export interface Item {
  id: string;
  name_ko: string;
  notes?: string;
}

/** 종족값/타입/특성 등 정적 데이터 (도감 단위). */
export interface SpeciesData {
  id: string;
  name_ko: string;
  types: TypeName[];
  base: StatTable;
  abilities: string[];
  /** 메타 표본 세트 (사용률 포함). */
  sample_sets?: SampleSet[];
  sprite_ref?: string;
}

export interface SampleSet {
  item?: string;
  ability?: string;
  tera?: TypeName;
  moves: string[]; // move id 들
  /** EV 스프레드: { atk:252, spe:252, ... } */
  ev?: Partial<StatTable>;
  /** 성격 보정: { plus:"spe", minus:"spa" } */
  nature?: { plus?: BoostKey; minus?: BoostKey };
  usage?: number;
}

/** 배틀에 실제 투입된 한 마리의 구체 상태(세트가 확정된 인스턴스). */
export interface PokemonInstance {
  species: string; // SpeciesData.id
  level: number;
  ability?: string;
  item?: string;
  tera?: TypeName;
  teraActive?: boolean;
  moves: string[];
  ev?: Partial<StatTable>;
  iv?: Partial<StatTable>;
  nature?: { plus?: BoostKey; minus?: BoostKey };
  // 동적 상태 (배틀 중)
  hpCur?: number;
  hpMax?: number;
  hpPct?: number; // 상대처럼 % 만 아는 경우
  boosts?: BoostTable;
  status?: StatusName;
}

/** 기획서 §부록 A — 턴 추천 입력 BattleState. */
export interface BattleState {
  regulation: string;
  format: "singles" | "doubles";
  field: {
    weather?: "sun" | "rain" | "sand" | "snow" | null;
    terrain?: "electric" | "grassy" | "psychic" | "misty" | null;
    trickRoom?: number; // 남은 턴
    tailwindSelf?: number;
    tailwindOpp?: number;
    screensSelf?: ("reflect" | "lightscreen" | "auroraveil")[];
  };
  self: { active: PokemonInstance; bench: PokemonInstance[] };
  opp: { active: PokemonInstance; teamRemaining: string[] };
}

/** 팀 프리뷰 입력 (§2-A). 12마리 정규화 결과. */
export interface TeamPreviewInput {
  regulation: string;
  format: "singles" | "doubles";
  myTeam: PokemonInstance[]; // 6마리 (또는 세트 미상이면 species만)
  oppTeam: PokemonInstance[]; // 6마리
  pickCount?: number; // 보통 3
}
